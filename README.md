# Porsche Club

A minimal events site for a Porsche club. Black, white and Guards Red.

- **Events**: board members post drives and meets with a title, date and time, meeting point, stops, destination and description.
- **Map and route**: each event shows a Google map of the route (meeting point → stops → destination), the stops as a list, and an *Open in Google Maps* button with the full route ready for navigation. Board members can also paste a link to a route planned elsewhere (Google Maps, Calimoto, Kurviger...) for members to follow exactly.
- **RSVP**: members tap *I'm going* with their name and car. Set a number of places to cap numbers; extra people go on a waiting list and move up if someone drops out. RSVPs close when the event starts.
- **Share**: *Share on WhatsApp* posts the event to your group chat, and event links (`/e/<id>`) show a preview with the date and route. *Add to calendar* downloads the event for any calendar app.
- **Board**: board members sign in with the board PIN (remembered on that device) to post, edit and delete events.

No member accounts needed. Each phone remembers its own RSVP, so people can only cancel their own.

## Run it

Needs [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
BOARD_PIN=your-secret-pin CLUB_NAME="Porsche Club Sussex" npm start
```

Then open http://localhost:3000.

| Variable       | Default        | What it does                                   |
|----------------|----------------|------------------------------------------------|
| `BOARD_PIN`    | `changeme`     | PIN board members sign in with. **Change this.** |
| `CLUB_NAME`    | `Porsche Club` | Name shown in the header and link previews     |
| `PORT`         | `3000`         | Port to listen on                              |
| `DATA_FILE`    | `data/db.json` | Where events are saved (when no database)      |
| `DATABASE_URL` | none           | Postgres connection string. When set, events are saved there |
| `TZ`           | `Europe/London` (for previews) | Time zone for dates in link previews |

## Put it online (free)

Same as the 5-a-side booker: a free **Neon** Postgres database plus a free **Render** web service.

1. Create a project at https://neon.com and copy its connection string (`postgresql://...`).
2. At https://render.com: *New* → *Web Service* → this repository. Build command `npm install`, start command `npm start`, instance type **Free**.
   Environment variables: `DATABASE_URL`, `BOARD_PIN`, `CLUB_NAME`.
3. Deploy and share the link with the club.

## Demo page

`node tools/build-demo.js` builds `demo/index.html`: the whole site in one file with sample events, no server needed.
Changes are saved only in the viewer's browser, and the board PIN is `1234`. Send it round to try the site out.

## Tests

```bash
npm test
```
