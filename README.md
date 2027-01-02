# Zest Music

A smart, offline-first music player for Android 7.0 or newer that plays the files already on your phone.

**Smart, with no network.** It learns what you play and skip, and builds queues of similar songs from your own library. All of this happens on your phone, with no account.

**Richer when you want it.** [Online features](#online-features) are separate modules that need a network connection: artist pictures, synced lyrics, translation, ListenBrainz and help finding music you don't have. Each is off until you turn it on or ask for it, and the player works without any of them.

There are no ads, analytics or crash reporting.

The design is Material 3 Expressive, in light and dark, built for one-handed use. Some workflow ideas come from Vanilla Music.

## Screenshots

| ![Artist page](assets/screenshots/artist-v4.png) | ![Playlists](assets/screenshots/playlists-v4.png) | ![Now playing](assets/screenshots/player-v4.png) |
| :---: | :---: | :---: |
| **Artist**: albums, play and shuffle | **Playlists**: Favorites and Discover | **Now playing**: queue, seek and similar songs |

## Features

**Library**

- Scans the folders you choose and never changes your files. It reads tags and MusicBrainz IDs, and rescans only what changed.
- For the best similar-song queues, tag with [MusicBrainz Picard](https://picard.musicbrainz.org/) and turn on **Use genres from MusicBrainz** (Options → Genres). Tags from beets or typed by hand also work.
- Browse artists, albums, songs and playlists. The first three have Recent and Most played views.
- Search that tolerates typos and accents.
- Playlists you can pin, reorder and give a cover.

**Playback**

- Plays in the background with media controls, and pauses when headphones disconnect.
- Swipe the cover to change songs. Hold the seek bar for fine seeking.
- Play next or add to the queue without losing it. You choose what tapping the current song does.
- Lyrics from `.lrc` files or tags. Timed lyrics follow the song, and a tap on a line jumps to it.

**Translation**

- A button on the cover translates titles, album names and lyrics. The title and each lyric line show the original with the translation below it. Long press the button to choose the languages.
- Artist names change only when MusicBrainz has a published name. They are never machine-translated.
- The phone does the translation. Your files and the original text do not change.
- The engine and language models are Mozilla's, from [Firefox Translations](https://github.com/mozilla/translations), under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/) and the other licenses in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Zest Music is not affiliated with or endorsed by Mozilla.
- Languages are Chinese, English, French, German, Italian, Japanese, Korean, Polish, Portuguese, Russian, Spanish and Ukrainian.
- The button shows a download icon when a language is missing. A download is about 15 to 40 MB, and the app asks first. Two languages other than English need two downloads. You can remove downloads in Settings.
- Translation needs Android 9 or newer and a 64-bit ARM processor. On Android 9, songs in Latin script get no button, because Android 10 added the language detection.
- Machine translation makes mistakes, including wrong or misspelled words.

**Listening**

- Star a song to add it to Favorites.
- Play and skip counts stay on the phone. A play counts at half the song or 4 minutes, and a skip is changing songs in the first 30 seconds.
- **Play similar songs** builds a queue from your own library, using genres, artists and your listening.
- Export Favorites and listening history to a file, and import it on a new phone. The file is not encrypted.

It scans AAC, AIFF, APE, ASF, CAF, DSD, FLAC, M4A, MP1–3, MP4, Musepack, Ogg, Opus, WAV, WMA and WavPack. Whether a file plays depends on your phone's decoders.

## Online features

Each of these needs a network connection and works on its own. Nothing is sent unless you turn a feature on or ask for it. Any service you contact sees your IP address.

| Feature | Service | What it does |
| --- | --- | --- |
| Artist images | MusicBrainz, Wikidata, Wikipedia, Wikimedia Commons | Finds artist pictures and who made them. |
| Lyrics download | LRCLIB | Finds synced lyrics for songs without them. |
| Translation languages | Google Cloud Storage | Downloads the Mozilla model for a language when you tap Download. |
| English titles and names | MusicBrainz | Finds published titles and names, and the language of a song's lyrics from its recording ID. Lyric text is not sent. Off until you agree, and you can turn it off in Settings. |
| ListenBrainz | listenbrainz.org | Syncs listens and Favorites, imports Favorites and recommends music in Discover. **Listens and favorited tracks are public.** |
| Find it | MusicBrainz, Bandcamp | Looks for where to get a recommended song you don't have. You can also keep it in a wishlist. |
| External search | An app or browser you choose | Passes on your search words, or a song title and artist name, to a YouTube search. |

The Privacy screen in Settings lists what each one sends. The ListenBrainz token is kept in secure storage. The token and listening history are excluded from phone backups.

## Stack

- Expo SDK 58, React Native 0.88, React 19, TypeScript
- Expo Router, NativeWind 4, Reanimated 4
- `expo-sqlite` with Drizzle ORM. Migrations run at start.
- `react-native-audio-api` for playback, with a patch in `patches/`
- `music-metadata` for tags, `zod` for validation, Vitest for tests

## F-Droid build

A release built only from source compiles the audio codecs first:

```sh
ANDROID_NDK=/path/to/ndk scripts/fdroid/build-codecs.sh /tmp/codecs node_modules/react-native-audio-api
```

The script needs CMake, and replaces the download of prebuilt libraries. `plugins/with-fdroid.js` and `package.json` make Gradle compile the Expo modules. The draft recipe is `scripts/fdroid/io.github.ivfrost.zestmusic.yml`.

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
| `modules/` | Native modules: folder scan, tag reading, SAF file access, private storage, external search, translation |
| `src/app/` | Screens (Expo Router) |
| `src/audio/` | Playback engine, queue, notification and listening sync |
| `src/components/` | UI components |
| `src/db/` | Schema and queries |
| `src/lib/` | Logic: scanning, search, similar queue, lyrics, backup, ListenBrainz, Discover |
| `drizzle/` | Database migrations |

## Run locally

You need Node, the Android SDK and the Android NDK. Expo Go does not run this app.

The translation engine is a Git submodule, and the commands below fetch it. The first build of the engine also downloads the PCRE2 source and checks its hash. To build without that download, set `ZEST_PCRE2_SOURCE_DIR` to an unpacked copy of PCRE2 10.50.

```bash
git clone https://github.com/ivfrost/zest-music.git
cd zest-music
git submodule update --init --depth 1 modules/translator/vendor/translations
git -C modules/translator/vendor/translations submodule update --init --recursive --depth 1 inference
npm install
npx expo run:android   # build and start on a device or emulator
npm test
```

## Versioning

Releases follow [Semantic Versioning](https://semver.org/) and use `vMAJOR.MINOR.PATCH` tags. Before a release:

1. Update `expo.version` in `app.json` and `version` in `package.json`.
2. Increment `expo.android.versionCode` (integer) and `expo.ios.buildNumber` (string) in `app.json`.
3. Run `npx expo prebuild --platform android --no-install` and `./gradlew assembleRelease`. Attach `android/app/build/outputs/apk/release/app-release.apk`, `LICENSE` and `THIRD_PARTY_NOTICES.md` to the GitHub release.
4. Push the exact commit you built and tag it. GitHub's source archives leave out the submodules, so say in the release notes where the rest of the source is:
   - the [translation engine](https://github.com/mozilla/translations/tree/69c16b73f5e907466799d79e14b8df2241479c41) and its `inference` submodules
   - [PCRE2 10.50](https://github.com/PCRE2Project/pcre2/releases/tag/pcre2-10.50)
   - the [audio codec libraries](https://github.com/software-mansion-labs/rn-audio-libs/tree/v4.0.0)
   - the [jaudiotagger 3.0.1 sources](https://repo1.maven.org/maven2/net/jthink/jaudiotagger/3.0.1/jaudiotagger-3.0.1-sources.jar)

## Support

If you enjoy Zest and find it useful, you can support it on Ko-fi.

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/G0O32DK1E5)

## License

Zest Music is free software under the GNU General Public License, version 3 or (at your option) any later version. It comes without any warranty. See [LICENSE](LICENSE). Version 1.0.0, and source published before the change to GPL, stays available under Apache-2.0.

Third-party code with its own terms is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
