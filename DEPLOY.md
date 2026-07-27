# Making Gmoji playable from ANY network (school wifi, mobile data, anything)

Right now, if you just run `node server.js` on your laptop, phones can only
join if they're on the exact same wifi network as your laptop. That's a
hard networking limit - a local IP like `192.168.x.x` literally doesn't
exist outside your router. To let students join from their own mobile
data or a different wifi, the server needs to live on the public internet
instead of just your laptop.

Below are two ways to do that.

---

## Option A: Deploy to Render (recommended - permanent URL, works everywhere)

Render has a free tier that needs no credit card and gives you a
permanent public URL. One thing to know: on the free tier, the server
"sleeps" after 15 minutes with no visitors and takes ~30-60 seconds to
wake up on the next request. **Open your game's URL yourself a few
minutes before the booth opens** to wake it up in advance - once people
are actively playing, it stays awake.

### Steps

1. **Put this project on GitHub** (Render deploys from a GitHub repo).
   - If you don't already have a GitHub account, make one at github.com.
   - Create a new repository (e.g. `gmoji`), and upload this whole
     `gmoji` folder to it (GitHub's website lets you drag-and-drop files
     if you don't want to use git commands).

2. **Create a Render account** at render.com (sign in with GitHub - no
   credit card needed).

3. **New Web Service** → connect your `gmoji` GitHub repo.

4. When asked for settings, use:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - Leave everything else on defaults, and deploy.

5. Once it deploys, Render gives you a URL that looks like
   `https://gmoji-xxxx.onrender.com`. Copy it.

6. Go to your Render service's **Environment** tab, add a new environment
   variable:
   - Key: `PUBLIC_URL`
   - Value: the exact URL from step 5 (e.g. `https://gmoji-xxxx.onrender.com`)

   Save - Render will redeploy automatically.

7. Once it's back up, visit `https://gmoji-xxxx.onrender.com/qr.html` -
   that's your real QR code page now, reachable from any network. Print
   it or display it on a tablet/monitor at the booth.

8. Staff run the game from `https://gmoji-xxxx.onrender.com/host.html`.

That's it - no laptop, no local wifi dependency. Any phone with internet
access (wifi OR mobile data) can now join.

---

## Option B: Quick tunnel with ngrok (fast, but temporary)

Good for a same-day test, less good for the actual event, since the free
version gives you a new random URL every time you restart it, and it
still depends on your laptop staying on, connected, and running.

1. Download ngrok from ngrok.com and make a free account (needed for the
   auth token).

2. In one terminal, start your game as usual:
   ```
   node server.js
   ```

3. In a **second** terminal, run:
   ```
   ngrok http 3000
   ```

4. ngrok will print a line like:
   ```
   Forwarding    https://a1b2-c3d4.ngrok-free.app -> http://localhost:3000
   ```
   That `https://...ngrok-free.app` URL is now a real public address.

5. Stop your server (Ctrl+C), then restart it with that URL set as
   `PUBLIC_URL` so the QR code/host page show the right link:

   **Windows cmd:**
   ```
   set PUBLIC_URL=https://a1b2-c3d4.ngrok-free.app
   node server.js
   ```

   **PowerShell:**
   ```
   $env:PUBLIC_URL="https://a1b2-c3d4.ngrok-free.app"
   node server.js
   ```

6. Visit `https://a1b2-c3d4.ngrok-free.app/qr.html` for your QR code.

Remember: every time you restart ngrok, you get a **new** URL, so you'd
need to reprint the QR code. This is fine for testing, but Option A is
much more reliable for the actual event day.
