# Zest Music

An offline-first music player for Android. The app scans granted folders, stores the library in SQLite, and plays files through `react-native-audio-api`. It supports background playback and a system media notification.

Zest Music takes workflow inspiration from Vanilla Music. It targets a native Android interface. It handles workflow details such as the tap action for the current song and one-handed controls. It also plays another song without clearing the current queue.

Everything works offline with no account. Audio files and the library database stay on the device. The app has no analytics, ads or crash reporting.

## Online features

Each one is off until you turn it on.

- **Artist images.** The app sends artist names to MusicBrainz, then uses the MusicBrainz ID with Wikidata to find an image on Wikimedia Commons.
- **Deezer fallback.** Deezer also receives the artist name.
- **ListenBrainz.** When you connect with your user token, the app sends your existing listening history and Favorites, then new listens and favorite changes. To match a favorite, it sends the artist and title, and it can read your recent listens. Listens and favorited tracks are public.

The Privacy screen in Settings lists what each service receives.

## Screenshots

|    ![Songs](assets/screenshots/songs-v2.png)    | ![Artist](assets/screenshots/artist-v2.png) | ![Now playing](assets/screenshots/player-v2.png) |
| :------------------------------------------: | :--------------------------------------: | :-------------------------------------------: |
| **Songs**: mode and album filters, play all |    **Artist**: hero, albums, counts     |       **Now playing**: queue and seek        |

## What works today

- Grant music folders through the Android SAF picker. The app then scans their tags into SQLite.
- Rescans run at app start and when the app returns to the foreground.
- A rescan skips files whose size and modification time did not change. It drops songs whose files are gone, but it keeps the playing track on screen until playback moves on.
- The scanner recognizes AAC, AIFF, APE, ASF, CAF, DSD (DFF/DSF), FLAC, M4A/M4B, MP1/2/3 and MP4. It also recognizes Musepack (MPC/MPP), Ogg-family (OGA/OGG/Opus/Speex), WAV, WMA and WavPack. Playback depends on Android native decoder support.
- Artists, Albums and Songs tabs include an All / Recent / Most played dropdown driven by persisted play counts. Recent lists can show the last played time for each item.
- Artist names that differ only by case, compatibility form or whitespace refer to one artist. Duplicate rows merge on refresh.
- The song long-press menu adds to a playlist, enqueues, plays next or plays now.
- The full player draws a soft glow in the cover's dominant color behind the artwork. The color is computed on the device, and Settings can turn the glow off.
- The Playlists tab creates playlists and adds songs from the song long-press menu. The app cannot delete the built-in Favorites playlist, which stays pinned first. Long-press a playlist to rename it, choose an automatic or custom cover, or delete it. Open a playlist to play it, drag the handle to reorder songs, or long-press a song to remove it.
- Tapping an album anywhere filters the Songs tab behind a dismissible chip.
- The artist page shows a rounded-square hero image, play and shuffle actions, an album list and library counts. Album rows show the release year when the tags include it, and the album list sorts newest first. After an upgrade, the app reindexes the library once to backfill release years from tags.
- The search overlay opens from the mini player and has Artists, Songs, Albums and Playlists scopes. It folds accents and Cyrillic text and tolerates typos with a bounded edit distance.
- When the current scope has no results, the search overlay suggests other scopes that have matches. The overlay stays open after you play or queue a song. Song results offer add to playlist, enqueue and play next.
- The full player shows cover art and controls for play/pause, previous/next, shuffle and repeat one/all. A star button beside the title toggles the current song in Favorites. Swipe the cover left or right to change track while the neighboring covers stay preloaded. Its seek bar supports long-press fine scrubbing and animates smoothly between native position ticks. An up-next sheet shows the queue, and artist and album links are tappable.
- The mini player has search, play/pause, next and expand controls. An upward swipe grows it into the full player, and only a downward swipe closes the full player. Long-press the track info to locate the current song in Songs.
- Long library, playlist, search and up-next lists keep only a window of rows around the viewport mounted. Fixed item layouts, eager batch prefetch during flings and stable scrollbars prevent empty spots.
- Background playback shows a media notification with play/pause, next/previous and a scrubber. Playback pauses when the last wired, USB or Bluetooth output disappears.
- Optional ListenBrainz sync queues listens and favorite changes while offline. You can pause it or disconnect.
- Settings control the tap action for the current song and last played time in Recent lists. They also set the artist image source and music folders.
- The interface uses Material 3 Expressive surfaces, motion and palette in light and dark mode. It follows the system setting.

## Stack

- Expo SDK 58, React Native 0.88, React 19, TypeScript
- Expo Router with native bottom tabs
- NativeWind 4 for styling, `react-native-reanimated` 4 for gestures and transitions
- `expo-sqlite` with Drizzle ORM. Migrations run at boot.
- `react-native-audio-api` for playback. It is a JSI module, so the app needs a dev build.
- `music-metadata` and `strtok3` read tags. `expo-image` loads artwork, and `zod` validates persisted shapes.

## Playback

When you select a song, the screen passes its URI to `AudioProvider` and the singleton `audioEngine`. The `saf-file-descriptor` module opens an Android SAF `content://` URI as a file descriptor. The engine plays the file from `/proc/self/fd/<fd>`. `StreamingAudio` then mounts the `Audio` component from `react-native-audio-api`. It passes the resulting source and the shared `AudioContext`.

The native file source accepts only filesystem paths. The engine probes the descriptor before use and reads from it when it is playable. When a provider cannot expose a playable descriptor, the engine falls back to one full copy in the app cache. Before descriptor playback, the app copied every `content://` URI into the cache before playback. The first tap on a track waited for a full copy, and each played track briefly existed twice on disk.

The signal path is:

```
SAF URI -> /proc/self/fd/<fd> (or a cached copy when the descriptor is unplayable)
        -> native file source -> MediaElementSource
        -> BiquadFilterNode (gain 0 dB) -> AudioContext.destination -> device output
```

The native module decodes and plays the file. The filter is currently neutral, so it does not change the sound. It is in the graph to support a future equalizer. Queue, shuffle order, repeat mode and position persist, so the app can restore playback after a restart.

The native file source reports its position about four times a second. The progress context isolates those ticks from the player controls. MiniPlayer and FullPlayer animate the bar on the UI thread between ticks, so the bar moves continuously instead of stepping. The `StreamingAudio` component uses memoization and stable callbacks. Position ticks therefore do not re-render the `Audio` element or re-register its native tracking.

The engine requests audio focus when a track starts and releases it when playback stops or errors. The engine resumes the `AudioContext` after a route change or a dead native output stream. When the last external output disappears, playback pauses and the position clock stops. When a device connects, playback continues on the new route.

## Data

- Tables: `artists`, `releases`, `songs`, `playlists` and the `song_playlists` join table. Songs carry duration, track number, play count and last played at.
- Playlists use the `song_playlists` join table for their many-to-many relation. Rows carry a `position` column that keeps the drag order. A playlist flagged with `is_favorites` is the built-in Favorites list. The app seeds it at startup and adopts an existing playlist with that title. Adding a song is idempotent. The composite primary key drops the duplicate, and the UI reports “Already in …” instead of reordering. The app enables `PRAGMA foreign_keys = ON` on its connection, so deleting a song or playlist removes its associations. Because SQLite leaves foreign keys off by default, `purgeOrphanedRows` also deletes releases and artists by hand.
- Inserts go through `src/db/library.ts`, which upserts artists and releases by MusicBrainz ID. Artist identity ignores case, compatibility forms and repeated whitespace. The `mergeDuplicateArtists` function folds existing duplicates on refresh, so releases stay attached to one artist row.
- Scanning separates responsibilities. The folder walk (`musicScan`), metadata and row building (`musicIndexer`) and upserts (`db/library`) each have their own module. The `MusicLocationContext` module publishes only scan state.
- The app writes play statistics once per actual playback. A small module store reads them, so ranking does not query the database.

## Structure

| Path                 | Contents                                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------------------------- |
| `modules/`           | `saf-file-descriptor` opens SAF URIs as fds. `audio-tags` reads tags natively                             |
| `patches/`           | `react-native-audio-api` patch: descriptor paths decode, media-element sources keep their file source alive |
| `src/app/`           | Expo Router routes: tabs, artist and playlist stacks, settings                                             |
| `src/audio/`         | engine with descriptor and cache sources, provider, queue, notifications                                   |
| `src/babel-plugins/` | Hermes compatibility transform for `file-type`                                                             |
| `src/components/`    | list rows, players, playlist picker and dialogs, snackbar, filter dropdown, tab menu, search, action sheet |
| `src/context/`       | library scan state and tab bar state                                                                       |
| `src/db/`            | Drizzle schema, select schemas, library upserts and playlist helpers                                       |
| `src/hooks/`         | theme, preferences, artist images, audio, library and playlist accessors                                   |
| `src/lib/`           | scan/index helpers, saved locations, stats, artist images, search folding, list virtualization, layout     |
| `src/theme/`         | MD3 tokens for spacing, type and radius, mapped into tailwind                                              |
| `src/types/`         | zod schemas and shared types                                                                               |
| `drizzle/`           | generated SQLite migrations                                                                                |

## Run locally

The app requires Node and a dev build. Expo Go does not run this app.

```bash
npm install
npx expo run:android
npx expo start -c    # after adding routes or changing tailwind classes
```

## Scope

- Tag editing is out of scope. Prepare tags externally with MusicBrainz Picard before scanning.
- The scanner reads embedded MusicBrainz IDs, falls back to tag names and never modifies files.
- The app displays missing metadata as `Unknown Artist` or `Unknown Album`.

## Known gaps

- The equalizer graph exists but has no effect yet.
- The app stores album artwork per release without deduplication. List rows render full-size covers instead of thumbnails.
- Cold start, idle CPU and rapid-skip notification updates still need follow-up. Profiling so far covers only debug builds.

## Versioning

Releases follow [Semantic Versioning](https://semver.org/) and use `vMAJOR.MINOR.PATCH` tags. Before a release:

1. Update `expo.version` in `app.json` and `version` in `package.json`.
2. Increment `expo.android.versionCode` (integer) and `expo.ios.buildNumber` (string) in `app.json`.
3. Add a `CHANGELOG.md` entry for the version.
4. Run `npx expo prebuild --platform android --no-install` and `./gradlew assembleRelease`. Attach `android/app/build/outputs/apk/release/app-release.apk` to the GitHub release.

## License

Apache-2.0. See [LICENSE](LICENSE).
