const express = require("express");
const http = require("http");
const path = require("path");
const os = require("os");
const QRCode = require("qrcode");
const { Server } = require("socket.io");
const questions = require("./questions.json");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// ==========================
// SERVE CLIENT FILES
// ==========================
app.use(express.static(path.join(__dirname, "client")));

// ==========================
// QR CODE (Phase A, step 1: "Scan & Load")
// ==========================
function getLocalIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return "localhost";
}

const PUBLIC_URL = process.env.PUBLIC_URL || null;
const LOCAL_IP = getLocalIP();
const JOIN_URL = PUBLIC_URL || `http://${LOCAL_IP}:${PORT}`;

app.get("/qr", async (req, res) => {
  try {
    const png = await QRCode.toBuffer(JOIN_URL, {
      width: 600,
      margin: 2,
      color: { dark: "#000000", light: "#FFFFFF" }
    });
    res.type("png").send(png);
  } catch (err) {
    console.error("QR generation failed:", err);
    res.status(500).send("QR generation failed");
  }
});

app.get("/join-url", (req, res) => {
  res.json({ url: JOIN_URL });
});

// ==========================
// MAIN MATCH DECK (Level 1 + Level 2 only - bonus round is separate)
// ==========================
function buildDeck() {
  const deck = [];
  ["level1", "level2"].forEach((key, idx) => {
    (questions[key] || []).forEach(q => {
      deck.push({ ...q, level: idx + 1 });
    });
  });
  return deck;
}

const deck = buildDeck();
const bonusPool = questions.bonusRound || [];

// Seconds per level/difficulty - fixed, no further shrinking within a level.
const LEVEL_TIME = { 1: 10, 2: 7, 3: 6 };
const LEVEL_LABELS = { 1: "EASY", 2: "MEDIUM", 3: "HARD" };

const MAX_PLAYERS_PER_TEAM = 3;
const WINNING_SCORE = 5;
const COUNTDOWN_MS = 3500; // matches the 3-2-1-GO! animation on the client
const LEVEL_UP_DISPLAY_MS = 2500; // how long the "Entering X difficulty!" warning shows

// ==========================
// GAME STATE - MAIN MATCH
// ==========================
let players = [];
let currentIndex = 0;
let roundNumber = 0;
let scores = { Red: 0, Blue: 0 };
let roundOver = false;
let gameRunning = false;
let lastAnnouncedLevel = null;

let roundTimer = null;
let timerInterval = null;

// ==========================
// GAME STATE - POST-MATCH BONUS ROUND
// ==========================
let pendingWinner = null; // { team, name, scores } - set when main match ends
let bonusDecisionMade = false;

let bonusActive = false;
let bonusTeam = null;
let bonusQuestions = [];
let bonusIndex = 0;
let bonusScore = 0;
let bonusRoundOver = false;
let bonusWinnerName = "";
let bonusFinalScores = null;

let bonusTimer = null;
let bonusTimerInterval = null;

// ==========================
// HELPERS
// ==========================
function currentQuestion() {
  return deck[currentIndex];
}

function resetGameState() {
  currentIndex = 0;
  roundNumber = 0;
  scores = { Red: 0, Blue: 0 };
  roundOver = false;
  lastAnnouncedLevel = null;
  clearTimeout(roundTimer);
  clearInterval(timerInterval);
}

function assignTeam() {
  const redCount = players.filter(p => p.team === "Red").length;
  const blueCount = players.filter(p => p.team === "Blue").length;

  if (redCount <= blueCount && redCount < MAX_PLAYERS_PER_TEAM) return "Red";
  if (blueCount < MAX_PLAYERS_PER_TEAM) return "Blue";
  if (redCount < MAX_PLAYERS_PER_TEAM) return "Red";
  return "Spectator";
}

function getTeamSocketIds(team) {
  return players.filter(p => p.team === team).map(p => p.id);
}

function emitToTeam(team, event, payload) {
  getTeamSocketIds(team).forEach(id => io.to(id).emit(event, payload));
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Lenient answer matching: strips punctuation/case, and forgives a small
// set of throwaway words (helps with trivia answers like "Flutter,
// Firebase, & Gemini AI" where exact punctuation is unrealistic to type
// under a timer on a phone). Deliberately NOT substring-based - that
// approach let "google cloud security" incorrectly match the Level 2
// "Google Cloud" answer, since one is a literal prefix of the other.
const FILLER_WORDS = new Set(["a", "an", "and", "the", "plus", "app", "apps", "ai"]);

function normalize(str) {
  return String(str).toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function coreWords(str) {
  return normalize(str).split(" ").filter(w => w && !FILLER_WORDS.has(w)).join(" ");
}

function isCorrect(typed, correct) {
  const t = normalize(typed);
  const c = normalize(correct);
  if (!t || !c) return false;
  if (t === c) return true;

  const tCore = coreWords(typed);
  const cCore = coreWords(correct);
  if (tCore && cCore && tCore === cCore) return true;

  return false;
}

// ==========================
// MAIN MATCH FLOW
// ==========================
function startRound() {
  roundOver = false;

  if (!currentQuestion()) currentIndex = 0; // safety: loop the deck
  const q = currentQuestion();

  const proceedToCountdown = () => {
    io.emit("startGame");

    setTimeout(() => {
      if (!gameRunning) return;

      const timeLimit = LEVEL_TIME[q.level] || 10;
      console.log(`📘 Round ${roundNumber + 1} | Level ${q.level} | ⏱️ ${timeLimit}s | ❓ ${q.answer}`);

      io.emit("newQuestion", { ...q, timeLimit });

      let timeLeft = timeLimit;
      io.emit("timerUpdate", timeLeft);

      timerInterval = setInterval(() => {
        timeLeft--;
        io.emit("timerUpdate", timeLeft);
        if (timeLeft <= 0) clearInterval(timerInterval);
      }, 1000);

      roundTimer = setTimeout(() => {
        if (roundOver) return;
        roundOver = true;
        clearInterval(timerInterval);

        io.emit("timeUp", { answer: q.answer });
        console.log("⏰ Time's Up!");

        setTimeout(() => nextQuestion(), 2500);
      }, timeLimit * 1000);
    }, COUNTDOWN_MS);
  };

  // Warn players before they hit a new difficulty for the first time.
  if (q.level !== lastAnnouncedLevel) {
    lastAnnouncedLevel = q.level;
    io.emit("levelUp", { level: q.level, label: LEVEL_LABELS[q.level] || "" });
    setTimeout(proceedToCountdown, LEVEL_UP_DISPLAY_MS);
  } else {
    proceedToCountdown();
  }
}

function nextQuestion() {
  currentIndex++;
  if (currentIndex >= deck.length) currentIndex = 0; // loop the deck
  roundNumber++;
  if (gameRunning) startRound();
}

function endMainMatch(winnerPlayer) {
  gameRunning = false;
  clearTimeout(roundTimer);
  clearInterval(timerInterval);

  const losingTeam = winnerPlayer.team === "Red" ? "Blue" : "Red";

  pendingWinner = { team: winnerPlayer.team, name: winnerPlayer.name, scores: { ...scores } };
  bonusDecisionMade = false;

  // Small pause so everyone sees the final round result first.
  setTimeout(() => {
    emitToTeam(losingTeam, "gameOver", {
      winnerTeam: winnerPlayer.team,
      winnerName: winnerPlayer.name,
      scores: pendingWinner.scores,
      viewerRole: "loser"
    });

    emitToTeam("Spectator", "gameOver", {
      winnerTeam: winnerPlayer.team,
      winnerName: winnerPlayer.name,
      scores: pendingWinner.scores,
      viewerRole: "spectator"
    });

    emitToTeam(winnerPlayer.team, "bonusRoundOffer", {
      winnerName: winnerPlayer.name,
      scores: pendingWinner.scores
    });
  }, 2500);
}

// ==========================
// BONUS ROUND FLOW (winning team only, 7 random questions)
// ==========================
function beginBonusRound(team, winnerName, finalScores) {
  bonusActive = true;
  bonusTeam = team;
  bonusWinnerName = winnerName;
  bonusFinalScores = finalScores;
  bonusQuestions = shuffle(bonusPool).slice(0, 7);
  bonusIndex = 0;
  bonusScore = 0;

  console.log(`🎁 ${team} team starting Bonus Round (${bonusQuestions.length} questions)`);

  emitToTeam(team, "levelUp", { level: 3, label: LEVEL_LABELS[3] + " (BONUS ROUND)" });
  setTimeout(() => startBonusQuestion(), LEVEL_UP_DISPLAY_MS);
}

function startBonusQuestion() {
  bonusRoundOver = false;

  emitToTeam(bonusTeam, "startGame");

  setTimeout(() => {
    if (!bonusActive) return;

    const q = bonusQuestions[bonusIndex];
    const timeLimit = LEVEL_TIME[3];

    console.log(`🎁 Bonus ${bonusIndex + 1}/${bonusQuestions.length} | ❓ ${q.answer}`);

    emitToTeam(bonusTeam, "newQuestion", {
      ...q,
      level: 3,
      timeLimit,
      bonusProgress: { current: bonusIndex + 1, total: bonusQuestions.length }
    });

    let timeLeft = timeLimit;
    emitToTeam(bonusTeam, "timerUpdate", timeLeft);

    bonusTimerInterval = setInterval(() => {
      timeLeft--;
      emitToTeam(bonusTeam, "timerUpdate", timeLeft);
      if (timeLeft <= 0) clearInterval(bonusTimerInterval);
    }, 1000);

    bonusTimer = setTimeout(() => {
      if (bonusRoundOver) return;
      bonusRoundOver = true;
      clearInterval(bonusTimerInterval);

      emitToTeam(bonusTeam, "timeUp", { answer: q.answer });
      setTimeout(() => failBonusRound(), 2500);
    }, timeLimit * 1000);
  }, COUNTDOWN_MS);
}

function nextBonusQuestion() {
  bonusIndex++;
  if (bonusIndex >= bonusQuestions.length) {
    finishBonusRound();
    return;
  }
  startBonusQuestion();
}

function finishBonusRound() {
  bonusActive = false;
  console.log(`🎁 Bonus Round complete for ${bonusTeam}: ${bonusScore}/${bonusQuestions.length}`);

  emitToTeam(bonusTeam, "gameOver", {
    winnerTeam: bonusTeam,
    winnerName: bonusWinnerName,
    scores: bonusFinalScores,
    viewerRole: "bonus",
    bonusSuccess: true,
    bonusScore,
    bonusTotal: bonusQuestions.length
  });
}

// One mistake (wrong answer OR timeout) ends the Bonus Round immediately -
// no retries, unlike the main match.
function failBonusRound() {
  bonusActive = false;
  console.log(`🎁 Bonus Round FAILED for ${bonusTeam} at question ${bonusIndex + 1}/${bonusQuestions.length}`);

  emitToTeam(bonusTeam, "gameOver", {
    winnerTeam: bonusTeam,
    winnerName: bonusWinnerName,
    scores: bonusFinalScores,
    viewerRole: "bonus",
    bonusSuccess: false,
    bonusScore,
    bonusTotal: bonusQuestions.length
  });
}

// ==========================
// CONNECTION
// ==========================
io.on("connection", socket => {
  console.log("✅ A player connected!");

  // ----- HOST CONTROLS -----
  socket.on("hostStartGame", () => {
    if (gameRunning) {
      console.log("⚠️ Game already running");
      return;
    }
    console.log("🚀 Host started the game!");
    gameRunning = true;
    pendingWinner = null;
    bonusDecisionMade = false;
    bonusActive = false;
    clearTimeout(bonusTimer);
    clearInterval(bonusTimerInterval);
    resetGameState();
    io.emit("scoreUpdate", scores);
    startRound();
  });

  socket.on("hostStopGame", () => {
    console.log("🛑 Host stopped the game!");
    gameRunning = false;
    bonusActive = false;
    pendingWinner = null;
    bonusDecisionMade = false;
    clearTimeout(bonusTimer);
    clearInterval(bonusTimerInterval);
    resetGameState();
    players = [];
    io.emit("gameStopped");
    io.emit("playerList", players);
  });

  // ----- PLAYER JOIN -----
  socket.on("joinGame", teamName => {
    const team = assignTeam();
    const player = { id: socket.id, name: teamName, team };
    players.push(player);

    console.log(`${teamName} joined as Team ${team}`);

    socket.emit("teamAssigned", team);
    io.emit("playerList", players);
    io.emit("scoreUpdate", scores);
  });

  // ----- ANSWERS (main match + bonus round) -----
  socket.on("submitAnswer", answer => {
    const player = players.find(p => p.id === socket.id);
    if (!player || player.team === "Spectator") return;

    // Bonus round takes priority if this player's team is currently in it.
    if (bonusActive && player.team === bonusTeam) {
      if (bonusRoundOver) return;

      const q = bonusQuestions[bonusIndex];

      if (isCorrect(answer, q.answer)) {
        bonusRoundOver = true;
        clearTimeout(bonusTimer);
        clearInterval(bonusTimerInterval);
        bonusScore++;

        console.log(`🎁 ${player.name} got bonus question ${bonusIndex + 1} right`);

        emitToTeam(bonusTeam, "answerResult", {
          winnerTeam: bonusTeam,
          winnerName: player.name,
          answer: q.answer,
          bonus: true
        });

        setTimeout(() => nextBonusQuestion(), 2500);
      } else {
        bonusRoundOver = true;
        clearTimeout(bonusTimer);
        clearInterval(bonusTimerInterval);

        emitToTeam(bonusTeam, "answerResult", {
          bonusFailed: true,
          answer: q.answer
        });

        setTimeout(() => failBonusRound(), 2500);
      }
      return;
    }

    // Main match
    if (roundOver || !gameRunning) return;

    const correctAnswer = currentQuestion().answer;

    if (isCorrect(answer, correctAnswer)) {
      roundOver = true;
      clearTimeout(roundTimer);
      clearInterval(timerInterval);

      scores[player.team]++;

      console.log(`🏆 ${player.name} (${player.team}) answered correctly`);

      io.emit("answerResult", {
        winnerTeam: player.team,
        winnerName: player.name,
        answer: correctAnswer,
        scores
      });

      io.emit("scoreUpdate", scores);

      if (scores[player.team] >= WINNING_SCORE) {
        endMainMatch(player);
        return;
      }

      setTimeout(() => nextQuestion(), 2500);
    } else {
      socket.emit("answerResult", {
        wrong: true,
        message: "Wrong answer ❌"
      });
    }
  });

  // ----- POST-MATCH DECISION (winning team only) -----
  socket.on("claimPrize", () => {
    const player = players.find(p => p.id === socket.id);
    if (!player || !pendingWinner || player.team !== pendingWinner.team || bonusDecisionMade) return;

    bonusDecisionMade = true;
    console.log(`🏆 ${pendingWinner.team} team claimed their prize (no bonus round)`);

    emitToTeam(pendingWinner.team, "gameOver", {
      winnerTeam: pendingWinner.team,
      winnerName: pendingWinner.name,
      scores: pendingWinner.scores,
      viewerRole: "winner"
    });
  });

  socket.on("startBonusRound", () => {
    const player = players.find(p => p.id === socket.id);
    if (!player || !pendingWinner || player.team !== pendingWinner.team || bonusDecisionMade) return;

    bonusDecisionMade = true;
    beginBonusRound(pendingWinner.team, pendingWinner.name, pendingWinner.scores);
  });

  // ----- DISCONNECT -----
  socket.on("disconnect", () => {
    players = players.filter(p => p.id !== socket.id);
    io.emit("playerList", players);
    console.log("❌ Player disconnected");
  });
});

server.listen(PORT, () => {
  console.log(`🚀 Gmoji is running!`);
  if (PUBLIC_URL) {
    console.log(`   Public URL (any network): ${JOIN_URL}`);
    console.log(`   Printable QR page:        ${JOIN_URL}/qr.html`);
    console.log(`   Host/staff screen:        ${JOIN_URL}/host.html`);
  } else {
    console.log(`   Local (this computer):    http://localhost:${PORT}`);
    console.log(`   Phones on SAME wifi only: ${JOIN_URL}`);
    console.log(`   Printable QR page:        ${JOIN_URL}/qr.html`);
    console.log(`   Host/staff screen:        ${JOIN_URL}/host.html`);
    console.log(`   ⚠️  No PUBLIC_URL set - only devices on this exact wifi network can join.`);
    console.log(`      See DEPLOY.md to make this work from any network.`);
  }
});