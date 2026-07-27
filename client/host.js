const socket = io();

const playersDiv = document.getElementById("players");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const status = document.getElementById("status");
const redScoreEl = document.getElementById("redScore");
const blueScoreEl = document.getElementById("blueScore");

// ==========================
// PLAYER LIST
// ==========================
socket.on("playerList", (players) => {
    playersDiv.innerHTML = "";

    if (players.length === 0) {
        playersDiv.innerHTML = "Waiting for players...";
        return;
    }

    players.forEach(player => {
        const dot = player.team === "Red" ? "🔴" : player.team === "Blue" ? "🔵" : "⚪";
        playersDiv.innerHTML += `<p>${dot} ${player.team} 🔹 ${player.name}</p>`;
    });
});

// ==========================
// SCORE UPDATE
// ==========================
socket.on("scoreUpdate", (scores) => {
    if (redScoreEl) redScoreEl.textContent = scores.Red;
    if (blueScoreEl) blueScoreEl.textContent = scores.Blue;
});

// ==========================
// START GAME
// ==========================
if (startBtn) {
    startBtn.addEventListener("click", () => {
        socket.emit("hostStartGame");
        if (status) status.innerHTML = "🚀 Game Started!";
    });
}

// ==========================
// STOP GAME
// ==========================
if (stopBtn) {
    stopBtn.addEventListener("click", () => {
        socket.emit("hostStopGame");
        if (status) status.innerHTML = "🛑 Game Stopped!";
        if (redScoreEl) redScoreEl.textContent = 0;
        if (blueScoreEl) blueScoreEl.textContent = 0;
    });
}

// ==========================
// GAME STOPPED MESSAGE
// ==========================
socket.on("gameStopped", () => {
    if (status) status.innerHTML = "🛑 Waiting for next game...";
});
