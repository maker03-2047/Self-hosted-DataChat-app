# Self-Hosted DataChat

A private, self-hosted chat web app. Runs entirely in Docker — nothing else needs
to be installed on your machine.

Features:
- Multiple independent chats (e.g. "Work", "Personal", "Project X")
- Each chat has its own name + profile picture
- Message timestamps are fully editable, any time, to any date/time
- Per-message font family, size, color, bold/italic
- Attach images, videos, audio, or any file — played/shown inline
- All files are saved to a folder **you** choose on your own computer
- All data stays local — nothing leaves your machine

## 1. Requirements

Just Docker (with Docker Compose, which comes bundled with Docker Desktop and
modern Docker installs — check with `docker compose version`).

## 2. Choose where your files get stored

Copy `.env.example` to `.env`:

```
cp .env.example .env
```

Then edit `.env` and set `MEDIA_PATH` to an absolute path on your computer,
for example:

```
MEDIA_PATH=/home/yourname/chat-media
```

or on Windows (Docker Desktop):

```
MEDIA_PATH=C:/Users/YourName/ChatMedia
```

Every image/video/audio/file you upload will physically live under that folder,
organized by chat. The message database (chat text, names, timestamps, styling)
lives right alongside it, in a `database` subfolder inside the same place —
so everything the app stores ends up in one folder you chose, nothing scattered
elsewhere. Back up that whole folder and you have everything.

## 3. Start it

From this folder, run:

```
docker compose up -d --build
```

The first build takes a minute or two (it compiles a small native SQLite
module inside the container). After that, starts are instant.

Open your browser to:

```
http://localhost:8080
```

## 4. Everyday use

- Click **+** in the sidebar to create a new chat.
- Click a chat to open it; click its name at the top to rename it; click the
  avatar circle to give it a picture.
- Use the toolbar above the message box to set font, size, color, bold/italic,
  the "sender" name, and the date/time the message should show as — change the
  date/time field before sending to backdate or future-date a message.
- Use the 📎 button to attach an image, video, audio clip, or any other file.
- Hover over any message to Edit or Delete it (editing lets you change the
  text, sender, timestamp, font, and color again, any time later).

## 5. Stopping / restarting

```
docker compose down       # stop
docker compose up -d      # start again (no rebuild needed)
docker compose logs -f    # view logs
```

## 6. Changing the port

Edit `docker-compose.yml` and change `"8080:3000"` to e.g. `"9000:3000"` to
serve on port 9000 instead, then `docker compose up -d --build`.

## 7. Notes on data safety

This app has no login/auth screen — anyone who can reach port 8080 on your
network can use it. It's intended for local/private use. If you want to
expose it beyond your own machine, put it behind a reverse proxy (e.g.
Caddy or Nginx) with authentication, or only access it over a VPN/Tailscale.
