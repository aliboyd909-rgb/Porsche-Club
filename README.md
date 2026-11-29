# Porsche Club

A minimal events site for a Porsche club. Black, white and Guards Red.

- **Events**: board members post drives and meets with a title, date and time, meeting point, stops, destination and description.
- **Paste a Google Maps link**: plan the drive in Google Maps, tap *Share*, and paste the link into the new event form. The meeting point, stops and destination fill themselves in (short `maps.app.goo.gl` links work too), and members' *Open in Google Maps* button opens that exact route.
- **Map and route**: when a board member saves an event, the site finds each place (meeting point → stops → destination) and works out the real driving route, with distance and drive time. Each event page draws that route on a plain grey map. *Open in Google Maps* opens directions with every stop already filled in. Links from other route planners (Calimoto, Kurviger...) can't fill in the places, but are kept as a *Full route* button.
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
| `MAP_COUNTRY`  | `gb`           | Country to search for places in (`''` for anywhere) |
| `ROUTING`      | on             | `off` skips route lookups; event pages then show a Google map instead |
| `GEOCODER_URL` / `ROUTER_URL` | OpenStreetMap's free Nominatim / OSRM servers | Your own servers, if the club outgrows the free ones |

### Routes

Routes come from free OpenStreetMap services: [Nominatim](https://nominatim.org) finds the places and
[OSRM](https://project-osrm.org) plans the driving route. Each route is looked up once, when an event is saved, which is
well within their fair-use limits for a club. If a place can't be found, the board member is told which one, and adding
a town or postcode usually fixes it. The map tiles come from [CARTO](https://carto.com/basemaps) (free with credit,
shown on the map). Distances are in miles.

## Put it online (free)

Same as the 5-a-side booker: a free **Neon** Postgres database plus a free **Render** web service.

1. Create a project at https://neon.com and copy its connection string (`postgresql://...`).
2. At https://render.com: *New* → *Web Service* → this repository. Build command `npm install`, start command `npm start`, instance type **Free**.
   Environment variables: `DATABASE_URL`, `BOARD_PIN`, `CLUB_NAME`.
3. Deploy and share the link with the club.

## Demo page

`node tools/build-demo.js` builds `demo/index.html`: the whole site in one file with sample events, no server needed.
Changes are saved only in the viewer's browser, and the board PIN is `1234`. Send it round to try the site out.
The sample events' real routes are kept in `tools/demo-routes.json`; delete it to look them up again.

## Tests

```bash
npm test
```
