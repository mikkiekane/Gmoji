const socket = io();

let myTeam = "";
let myTeamName = "";

// ==========================
// TYPO DICTIONARY (matches spec's data dictionary)
// ==========================
const typoDictionary = {
    "gmal": "Gmail",
    "g mail": "Gmail",
    "google mail": "Gmail",

    "g drive": "Google Drive",
    "googl drive": "Google Drive",
    "drive": "Google Drive",

    "yt": "YouTube",
    "you tube": "YouTube",
    "youtub": "YouTube",

    "g maps": "Google Maps",
    "maps": "Google Maps",
    "map": "Google Maps",

    "g photos": "Google Photos",
    "photos": "Google Photos",

    "g meet": "Google Meet",
    "meet": "Google Meet",

    "g translate": "Google Translate",
    "translate": "Google Translate",

    "g calendar": "Google Calendar",
    "calendar": "Google Calendar",

    "g sheets": "Google Sheets",
    "sheets": "Google Sheets",

    "fluttr": "Flutter",
    "fluter": "Flutter",

    "geminy": "Gemini",
    "gmini": "Gemini",
    "jemini": "Gemini",

    "google cloud": "Google Cloud Security",
    "cloud security": "Google Cloud Security",
    "g cloud security": "Google Cloud Security",

    "firebas": "Firebase",
    "base fire": "Firebase",

    "g earth": "Google Earth",
    "google earth": "Google Earth",

    "g forms": "Google Forms",
    "forms": "Google Forms",
    "form": "Google Forms",

    "g search": "Google Search",
    "google search": "Google Search",
    "search": "Google Search",

    "g slides": "Google Slides",
    "slides": "Google Slides",
    "slide": "Google Slides",

    "yt music": "YouTube Music",
    "youtube music": "YouTube Music",
    "music": "YouTube Music"
};

// ==========================
// JOIN GAME
// ==========================
document.addEventListener("DOMContentLoaded", () => {
    const joinBtn = document.getElementById("joinBtn");

    if (joinBtn) {
        joinBtn.addEventListener("click", () => {
            const teamName = document.getElementById("teamName").value.trim();

            if (teamName === "") {
                alert("Enter team name");
                return;
            }

            myTeamName = teamName;
            socket.emit("joinGame", teamName);
        });
    }
});

// ==========================
// TEAM ASSIGN -> WAITING ROOM
// ==========================
socket.on("teamAssigned", (team) => {
    myTeam = team;

    const colorDot = team === "Red" ? "🔴" : team === "Blue" ? "🔵" : "⚪";

    document.getElementById("app").innerHTML = `
        <div class="game-container">
            <h1>🎮 Gmoji</h1>
            <h2>${colorDot} You are Team ${team}</h2>
            <p class="pulse">Waiting for next round...</p>
        </div>
    `;
});

// ==========================
// LEVEL-UP WARNING (before a new difficulty starts)
// ==========================
socket.on("levelUp", (data) => {
    document.getElementById("app").innerHTML = `
        <div class="game-container level-up-screen">
            <h1>⚠️ Entering</h1>
            <h1 class="level-up-label">${data.label}</h1>
            <p>Get ready...</p>
        </div>
    `;
});

// ==========================
// COUNTDOWN (3-2-1-GO!)
// ==========================
socket.on("startGame", () => {
    let count = 3;
    const app = document.getElementById("app");

    app.innerHTML = `<div class="game-container countdown"><h1 id="countdownNum">${count}</h1></div>`;

    const interval = setInterval(() => {
        count--;
        const el = document.getElementById("countdownNum");

        if (count > 0) {
            if (el) el.textContent = count;
        } else if (count === 0) {
            if (el) el.textContent = "GO!";
        } else {
            clearInterval(interval);
        }
    }, 1000);
});

// ==========================
// NEW QUESTION (emoji or trivia type)
// ==========================
socket.on("newQuestion", (question) => {
    const app = document.getElementById("app");
    const startingTime = question.timeLimit;
    const isTrivia = question.type === "trivia";
    const isBonusRound = question.level === 3;

    const progressLabel = question.bonusProgress
        ? `Bonus ${question.bonusProgress.current}/${question.bonusProgress.total}`
        : `Level ${question.level}`;

    const promptBlock = isTrivia
        ? `<div class="trivia-question">${question.question}</div>`
        : `<div class="emoji">${question.emoji}</div>`;

    // No typo-assistance suggestion box in the Bonus Round - it's meant
    // to be the hard round, no hints.
    const suggestionBlock = isBonusRound ? "" : `<div id="suggestion"></div>`;

    app.innerHTML = `
        <div class="game-container question-screen">
            <div id="timer" class="timer-badge">⏱️ ${startingTime}</div>

            <h3 class="level-label">${progressLabel}</h3>

            ${promptBlock}

            ${suggestionBlock}

            <input id="answerInput" type="text" placeholder="Type answer" autocomplete="off">
            <button id="submitAnswer">Submit</button>
        </div>
    `;

    const input = document.getElementById("answerInput");
    const button = document.getElementById("submitAnswer");
    const suggestion = document.getElementById("suggestion");

    // mobile focus - and once the keyboard opens, force the Submit button
    // into view. On phones, the keyboard can cover the bottom half of the
    // screen, which was pushing Submit out of reach entirely.
    setTimeout(() => {
        input.focus();
        setTimeout(() => {
            button.scrollIntoView({ block: "center", behavior: "smooth" });
        }, 300);
    }, 300);

    input.addEventListener("focus", () => {
        setTimeout(() => {
            button.scrollIntoView({ block: "center", behavior: "smooth" });
        }, 300);
    });

    // Typo suggestion: waits for a short pause in typing (debounced), and
    // ONLY suggests corrections that match THIS question's actual answer -
    // otherwise a typo dictionary entry meant for a different question
    // (e.g. "google cloud" -> Google Cloud Security) could wrongly pop up
    // during an unrelated question (e.g. the Level 2 "Google Cloud" one).
    // Disabled entirely for the Bonus Round - it's meant to be the hard
    // round, no hints.
    if (!isBonusRound) {
        let typingTimer;
        let lastSuggestionText = "";

        input.addEventListener("input", () => {
            clearTimeout(typingTimer);

            typingTimer = setTimeout(() => {
                const typed = input.value.toLowerCase().trim();
                let match = null;

                if (typed.length >= 2) {
                    const key = Object.keys(typoDictionary).find(
                        k => (typed === k || typed.includes(k) || k.includes(typed))
                             && typoDictionary[k] === question.answer
                    );
                    if (key) match = typoDictionary[key];
                }

                const nextText = match ? `💡 Did you mean ${match}?` : "";

                if (nextText !== lastSuggestionText) {
                    lastSuggestionText = nextText;
                    suggestion.innerHTML = match
                        ? `<span class="suggestion-bubble">${nextText}</span>`
                        : "";
                    suggestion.dataset.answer = match || "";
                }
            }, 350);
        });

        suggestion.addEventListener("click", () => {
            const answer = suggestion.dataset.answer;

            if (answer) {
                input.value = answer;
                suggestion.innerHTML = "";
                lastSuggestionText = "";
                input.focus();
            }
        });
    }

    function submit() {
        const answer = input.value.trim();
        if (answer !== "") {
            socket.emit("submitAnswer", answer);
        }
    }

    button.addEventListener("click", submit);
    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            submit();
        }
    });
});

// ==========================
// TIMER (with panic mode)
// ==========================
socket.on("timerUpdate", (time) => {
    const timer = document.getElementById("timer");
    if (!timer) return;

    timer.innerHTML = `⏱️ ${time}`;

    if (time <= 3) {
        timer.classList.add("panic");
    } else {
        timer.classList.remove("panic");
    }
});

// ==========================
// TIME UP (now shows the correct answer)
// ==========================
socket.on("timeUp", (data) => {
    document.getElementById("app").innerHTML = `
        <div class="game-container">
            <h1 class="timeup-flash">⏰ TIME'S UP!</h1>
            <p>The correct answer was <strong>${data.answer}</strong>!</p>
            <p>Next round starting...</p>
        </div>
    `;
});

// ==========================
// ANSWER RESULT (wrong = shake/flash, correct = win/lose screen)
// ==========================
socket.on("answerResult", (result) => {
    // Bonus round wrong answer = immediate failure, no retry.
    if (result.bonusFailed) {
        document.getElementById("app").innerHTML = `
            <div class="game-container result-lose">
                <h1>❌ Wrong Answer!</h1>
                <p>The correct answer was <strong>${result.answer}</strong>.</p>
                <p>Bonus Round Failed...</p>
            </div>
        `;
        return;
    }

    if (result.wrong) {
        const input = document.getElementById("answerInput");
        if (input) {
            input.classList.add("shake", "wrong-flash");
            setTimeout(() => {
                input.classList.remove("shake", "wrong-flash");
                input.value = "";
                input.focus();
            }, 500);
        }
        return;
    }

    // Bonus round: only the winning team sees this, so no win/lose framing.
    if (result.bonus) {
        document.getElementById("app").innerHTML = `
            <div class="game-container result-win">
                <h1>✅ ${result.winnerName} got it!</h1>
                <p>The correct answer is <strong>${result.answer}</strong>!</p>
                <p>Next bonus question coming up...</p>
            </div>
        `;
        return;
    }

    const iWon = result.winnerTeam === myTeam;
    const resultClass = iWon ? "result-win" : "result-lose";
    const headline = iWon
        ? "🎉 YOU WON THE ROUND!"
        : `${result.winnerName} WAS FASTER!`;

    document.getElementById("app").innerHTML = `
        <div class="game-container ${resultClass}">
            <h1>${headline}</h1>

            <h2>🔴 ${result.scores.Red} &nbsp;&nbsp; 🔵 ${result.scores.Blue}</h2>

            <p>The correct answer is <strong>${result.answer}</strong>!</p>

            <p>Next round starting...</p>
        </div>
    `;
});

// ==========================
// BONUS ROUND OFFER (winning team only)
// ==========================
socket.on("bonusRoundOffer", (data) => {
    document.getElementById("app").innerHTML = `
        <div class="game-container final-screen">
            <h1>🎉 You Won the Match!</h1>
            <h2>🔴 ${data.scores.Red} &nbsp;&nbsp; 🔵 ${data.scores.Blue}</h2>

            <p>Want to go for the <strong>Bonus Round</strong> for much better prizes,
               or claim your current prize now?</p>

            <p class="warning-line">⚠️ If your team commits one mistake, it results in immediate failure.</p>

            <button id="playBonusBtn">🎁 Play Bonus Round</button>
            <button id="claimPrizeBtn" class="secondary-btn">🏆 Claim My Prize</button>
        </div>
    `;

    document.getElementById("playBonusBtn").addEventListener("click", () => {
        socket.emit("startBonusRound");
    });

    document.getElementById("claimPrizeBtn").addEventListener("click", () => {
        socket.emit("claimPrize");
    });
});

// ==========================
// GAME OVER -> ACTIVITY COMPLETE
// ==========================
socket.on("gameOver", (result) => {
    let heading = "✅ Activity Complete!";
    let subheading = `🏆 Team ${result.winnerName} Wins!`;
    let extraLine = "";
    let ctaLine = `<p class="cta">📸 Show this screen to the staff to claim your stamp!</p>`;

    if (result.viewerRole === "loser") {
        subheading = `🏆 Team ${result.winnerName} Won This Match`;
        extraLine = `<p>Good game! You still earned your stamp for playing.</p>`;
    } else if (result.viewerRole === "bonus") {
        if (result.bonusSuccess) {
            heading = "✅ Bonus Round Complete!";
            subheading = `🎁 You scored ${result.bonusScore}/${result.bonusTotal} in the Bonus Round!`;
            extraLine = `<p>Show this to the staff to claim your upgraded prize.</p>`;
        } else {
            heading = "❌ Bonus Round Failed";
            subheading = `🎁 You scored ${result.bonusScore}/${result.bonusTotal} before a mistake ended it.`;
            extraLine = `<p>Nice try! Show this to the staff to claim your prize.</p>`;
        }
        ctaLine = ""; // extraLine above already covers the claim instruction for bonus outcomes
    } else if (result.viewerRole === "winner") {
        extraLine = `<p>You claimed your prize without the Bonus Round.</p>`;
    }

    document.getElementById("app").innerHTML = `
        <div class="game-container final-screen">
            <h1>${heading}</h1>
            <h2>${subheading}</h2>

            <p>🔴 ${result.scores.Red} &nbsp;&nbsp; 🔵 ${result.scores.Blue}</p>

            ${extraLine}

            ${ctaLine}

            <a class="community-link" href="https://gdg.community.dev/YOUR-CHAPTER-LINK-HERE" target="_blank" rel="noopener">
                Join the GDGC Community →
            </a>
        </div>
    `;
});

// ==========================
// GAME STOPPED
// ==========================
socket.on("gameStopped", () => {
    document.getElementById("app").innerHTML = `
        <div class="game-container">
            <h1>🛑 Game stopped</h1>
            <p>Host ended the game.</p>
        </div>
    `;
});