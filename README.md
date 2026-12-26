# TV Ads Manager

Show picture and video ads on the TVs of many restaurants, and run all of it from a phone.

- **Phone app (PWA):** upload, fit to landscape and portrait, zoom, move, rotate, turn on or off, reorder, delete.
- **Named screens:** each TV gets a name and is connected once, by scanning its QR code or typing a 6 letter code.
- **Never the same ad twice:** the server plans every screen of a restaurant together, so one ad is never on two of its screens at the same moment. (An admin can allow repeats in Settings when there are too few ads.)
- **TVs that keep going:** a TV remembers its screen after a restart, keeps its ads on the device, and plays on when the internet is gone. It asks to reconnect only when its connection was removed.
- **Many restaurants:** a Super Admin adds restaurants and screen limits. Each restaurant has its own PostgreSQL schema.
- **Monthly price:** the Super Admin sets a price for each restaurant (99 QAR unless changed), marks it as paid when the money comes in, and sees who still has to pay. Nothing is charged online, and ads never stop by themselves.

Malayalam setup guide: [docs/setup-ml.md](docs/setup-ml.md)

## Put it on a server

You need a Linux server with [Docker](https://docs.docker.com/engine/install/) (2 CPU cores and 4 GB of memory are a good start; videos are prepared on it), ports 80 and 443 open, and a domain that points to it.

```bash
git clone https://github.com/nihal8547/Tv_ads_Manager.git
cd Tv_ads_Manager
cp .env.example .env
nano .env            # address, database password, first Super Admin
docker compose up -d --build
```

Open `https://your-domain`, sign in as the Super Admin and add a restaurant. Its admin gets a link to set their own password.

On each TV open `https://your-domain/tv`. On the phone: **Screens → Add screen**, give it a name, scan the QR code.

| Container | Does |
| --- | --- |
| `caddy` | https address, sends each request to the right place |
| `web` | Next.js: the phone app and the Super Admin pages |
| `service` | Node.js: uploads, preparing files with ffmpeg, the plan of what plays where, the TV page, live updates |
| `migrate` | runs once at every start and updates the database |
| `postgres` | PostgreSQL 17: shared tables in `public`, one schema per restaurant |

### Update

```bash
git pull && docker compose up -d --build
```

TVs keep playing during the update and load a new TV page by themselves.

### Back up

Ads live in the `media` volume and everything else in the database. Keep copies of both somewhere else.

```bash
mkdir -p backups
docker compose exec -T postgres pg_dump -U tvads -Fc tvads > backups/tvads.dump
docker compose exec -T service tar -C /data/media -cf - . > backups/media.tar
```

`docker compose down` keeps the data. `docker compose down -v` deletes all of it.

## Opening by itself when the TV turns on

A web page cannot start itself on a TV. For that there is a small Android TV app in [`android/`](android), for Android TV, Google TV, or an Android TV box on the HDMI port. GitHub builds it: **Actions → Android TV app → latest run → Artifacts**. Set the repository variable `APP_URL` first and nobody has to type the address on the TV. Install the APK, open it once, and allow "display over other apps" so Android lets it start by itself.

Home models of Samsung and LG do not allow this. Use a TV box on those, or open the page from a bookmark in the TV's browser; it goes straight to the ads.

### Full screen

In the TV's browser, open the address, connect the TV, then press OK on the remote. The address bar goes away and stays away, through ads, reconnecting and lost internet, until the browser is closed or the TV is turned off. After that, open the page and press OK again: browsers do not let a page hide the bar by itself. A note at the bottom of the screen asks for OK until it is pressed. The Android TV app is always full screen. On a computer used as a TV, start Chrome with `--kiosk https://your-domain/tv` and it is always full.

## Work on the code

Needs Node 22, PostgreSQL 15 or later, `ffmpeg`, and `heif-convert` (package `libheif-examples`) for HEIC photos.

```bash
npm ci
cp .env.example .env   # set DATABASE_URL, APP_URL=http://localhost:3000 and the Super Admin
npm run dev            # http://localhost:3000 and http://localhost:3000/tv
```

```bash
npm run typecheck
TEST_DATABASE_URL=postgres://tvads:tvads@localhost:5432/tvads_test npm test   # empties that database
```

- `src/shared/schedule.ts` decides which ad plays where and when; `test/schedule.test.ts` proves two screens never clash.
- `src/shared/layout.ts` places a picture in the frame. The phone preview and the finished file both use it.
- `src/db/migrations.ts` holds the SQL for the shared tables and for each restaurant's schema. Add new steps at the end; never change old ones.
- `service/tv/` is the TV page, in old-style JavaScript on purpose: many TVs have browsers from 2017 or earlier.
