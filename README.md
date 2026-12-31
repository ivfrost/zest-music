# Zest Music

An offline-first music player for Android. The app scans granted folders, stores the library in SQLite, and plays files through `react-native-audio-api`. It supports background playback and a system media notification.

Zest Music takes workflow inspiration from Vanilla Music. It targets a native Android interface. It handles workflow details such as the tap action for the current song and one-handed controls. It also plays another song without clearing the current queue.

Everything works offline with no account. There are no analytics, ads or crash reporting.

## Screenshots

|    ![Songs](assets/screenshots/songs-v2.png)    | ![Artist](assets/screenshots/artist-v2.png) | ![Now playing](assets/screenshots/player-v2.png) |
| :------------------------------------------: | :--------------------------------------: | :-------------------------------------------: |
| **Songs**: mode and album filters, play all |    **Artist**: hero, albums, counts     |       **Now playing**: queue and seek        |

## Features

**Library**

- Reads the folders you grant and never changes your files. It uses embedded tags and MusicBrainz IDs, and rescans only what changed.
- For the best similar-song queues, tag with [MusicBrainz Picard](https://picard.musicbrainz.org/) and turn on **Use genres from MusicBrainz** (Options → Genres). Tags from beets or typed by hand also work.
- Artists, Albums, Songs and Playlists, with Recent and Most played views.
- Search that tolerates typos and accents.

**Playback**

- Background playback with a media notification. It pauses when headphones disconnect.
- Full player with swipeable covers, an up-next queue, shuffle, repeat and fine seeking.
- Lyrics from `.lrc` files or tags, with optional download.

**Listening**

- A star adds a song to Favorites.
- Play and skip counts stay on the device. A play counts at half the song or 4 minutes. A skip is a change of song in the first 30 seconds.
- **Play similar songs** builds a queue from your own library, using genres, artists and what you play.
- **Export to file** and **Import from file** move Favorites and listening history between phones. The file is not encrypted.

## Online features

Nothing is sent unless you turn a feature on or ask for it. Any service you contact sees your IP address.

| Feature | Service | What it does |
| --- | --- | --- |
| Artist images | MusicBrainz, Wikidata, Wikimedia Commons | Finds artist pictures. Deezer is a separate fallback. |
| Lyrics download | LRCLIB | Finds synced lyrics for songs without them. |
| ListenBrainz | listenbrainz.org | Sends listens and Favorites, imports Favorites and shows recommendations. **Listens and favorited tracks are public.** |
| Find it | MusicBrainz, Bandcamp | Looks for where to get a recommended song you don't have. |
| External search | An app or browser you choose | Passes on your search words. |

The Privacy screen in Settings lists what each one sends. The ListenBrainz token is kept in secure storage. The token and listening history are excluded from phone backups.

## Stack

- Expo SDK 58, React Native 0.88, React 19, TypeScript
- Expo Router, NativeWind 4, Reanimated 4
- `expo-sqlite` with Drizzle ORM. Migrations run at start.
- `react-native-audio-api` for playback, with a patch in `patches/`
- `music-metadata` for tags, `zod` for validation, Vitest for tests

## Playback

The engine opens a song's SAF URI as a file descriptor and plays `/proc/self/fd/<fd>`. If a provider cannot give a playable descriptor, it plays a copy from the app cache.

```
SAF URI -> file descriptor (or cached copy) -> native decoder
        -> BiquadFilterNode (neutral, reserved for an equalizer) -> output
```

Queue, shuffle order, repeat mode and position are saved and restored after a restart.

## Data

- The library database holds artists, releases, songs and playlists. Favorites is a built-in playlist.
- A second database holds listening history, sync queues and recommendations. It lives in storage that Android does not back up.

## Structure

| Path | Contents |
| --- | --- |
| `modules/` | Native modules: folder scan, tag reading, SAF file access, private storage, external search |
| `src/app/` | Screens (Expo Router) |
| `src/audio/` | Playback engine, queue, notification and listening sync |
| `src/components/` | UI components |
| `src/db/` | Schema and queries |
| `src/lib/` | Logic: scanning, search, similar queue, lyrics, backup, ListenBrainz, Discover |
| `drizzle/` | Database migrations |

## Run locally

You need Node and the Android SDK. Expo Go does not run this app.

```bash
npm install
npx expo run:android
npm test
```

## Versioning

Releases follow [Semantic Versioning](https://semver.org/) and use `vMAJOR.MINOR.PATCH` tags. Before a release:

1. Update `expo.version` in `app.json` and `version` in `package.json`.
2. Increment `expo.android.versionCode` (integer) and `expo.ios.buildNumber` (string) in `app.json`.
3. Add a `CHANGELOG.md` entry for the version.
4. Run `npx expo prebuild --platform android --no-install` and `./gradlew assembleRelease`. Attach `android/app/build/outputs/apk/release/app-release.apk` to the GitHub release.

## License

Copyright © 2026 ivfrost.

Zest Music is free software under the GNU General Public License, version 3 or (at your option) any later version. It comes without any warranty. See [LICENSE](LICENSE).

Third-party code with its own terms is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
