import { getCurrentTrackInfo, getSongDisplayInfo } from '@/audio/trackHelpers';
import { FullPlayer } from '@/components/player/FullPlayer';
import { MiniPlayer, MiniPlayerContent } from '@/components/player/MiniPlayer';
import { addSongToPlaylist, removeSongFromPlaylist } from '@/db/library';
import { useAudio, useAudioActions } from '@/hooks/useAudio';
import { useRecommendedSongIds } from '@/hooks/useDiscover';
import { useFavorites } from '@/hooks/useFavorites';
import { useFavoriteSync } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase, usePlaylists } from '@/hooks/usePlaylists';
import { useSimilarQueue } from '@/hooks/useSimilarQueue';
import { setAlbumFilter } from '@/lib/albumFilter';
import {
  MINI_PLAYER_GAP,
  MINI_PLAYER_HEIGHT,
  TAB_BAR_HEIGHT,
} from '@/lib/layout';
import { requestLocateSong } from '@/lib/locateSong';
import { setPlayerCovering } from '@/lib/playerCover';
import { openSearch } from '@/lib/searchOverlay';
import { skipControls } from '@/lib/skipControls';
import { radius } from '@/theme';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import {
  type ReactNode,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
  PanResponder,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { LyricsGuard } from './LyricsOverlay';

/** Keeps the last render of something that cannot be seen. */
const HeldWhileHidden = memo(
  ({ children }: { hidden: boolean; children: ReactNode }) => children,
  (_previous, next) => next.hidden,
);

type PlayerLayerProps = {
  layoutHeight: number;
  onAddToPlaylist: (songId: string) => void;
  onSnackbar: (text: string) => void;
};

/**
 * Owns the mini and full player. It is a child of the tabs layout so playback
 * state changes re-render this layer only, rather than the whole tab
 * navigator and every mounted tab screen.
 */
/** Shows the playing song where its queue started, or in Songs. */
function useLocateCurrentSong() {
  const { currentUri, queueRoute } = useAudio();
  const playlists = usePlaylists();

  return useCallback(() => {
    if (!currentUri) return;
    requestLocateSong(currentUri);
    const id = /^\/playlists\/([^/]+)$/.exec(queueRoute)?.[1];
    if (id && playlists.some(playlist => playlist.id === id)) {
      router.navigate(
        { pathname: '/playlists/[id]', params: { id } },
        { withAnchor: true },
      );
      return;
    }
    setAlbumFilter(null);
    router.navigate('/songs');
  }, [currentUri, queueRoute, playlists]);
}

export function PlayerLayer({
  layoutHeight,
  onAddToPlaylist,
  onSnackbar,
}: PlayerLayerProps) {
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const {
    isPlaying,
    isLoading,
    isShuffling,
    repeatMode,
    currentUri,
    durationSeconds,
    playbackError,
    clearPlaybackError,
    seekTo,
    togglePlayback,
    toggleShuffle,
    toggleLoop,
    playPrevious,
    playNext,
    queueUris,
    queueIndex,
    queueLabel,
    pausedUris,
    playQueueTrackAt,
    isSimilarQueue,
  } = useAudio();
  const { stopSimilarQueue } = useAudioActions();
  const {
    songs,
    artistNameById,
    releaseById,
    removedNowPlaying,
    removeMissingSong,
  } = useMusicLocations();
  const { colors, rippleColor } = useMaterialTheme();
  const db = useLibraryDatabase();
  const { playlistId: favoritesPlaylistId, songIds: favoriteSongIds } =
    useFavorites();
  const { playSimilar } = useSimilarQueue();
  const recommendedIds = useRecommendedSongIds();
  const { noteFavoriteChange } = useFavoriteSync();
  const playSimilarFromCurrent = useCallback(() => {
    if (!currentUri) return;
    void playSimilar(currentUri).then(result => {
      if (result.kind === 'started') void Haptics.selectionAsync();
      setSimilarNotice({
        uri: currentUri,
        text:
          result.kind === 'started'
            ? 'Similar songs on'
            : 'No similar songs found',
      });
    });
  }, [currentUri, playSimilar]);
  // Keyed by track, so the notice never carries over to another song.
  // Shown in the player header: a snackbar would cover the controls.
  const [similarNotice, setSimilarNotice] = useState<{
    uri: string;
    text: string;
  } | null>(null);
  useEffect(() => {
    if (!similarNotice) return;
    const timer = setTimeout(() => setSimilarNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [similarNotice]);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();

  const { currentSong, currentTitle, currentArtist } = useMemo(
    () => getCurrentTrackInfo(songs, currentUri, artistNameById, isLoading),
    [songs, currentUri, artistNameById, isLoading],
  );
  const currentArtworkUri = useMemo(
    () =>
      currentSong
        ? (releaseById.get(currentSong.releaseId)?.artworkUri ?? null)
        : null,
    [currentSong, releaseById],
  );
  // A removed folder no longer contains the playing track, so its captured data
  // stands in for the library lookup until playback moves on.
  const playingTitle = removedNowPlaying?.title ?? currentTitle;
  const playingArtist = removedNowPlaying?.artist ?? currentArtist;
  const playingArtistLinks = useMemo(() => {
    if (removedNowPlaying || !currentSong) return [];
    return currentSong.artistIds.flatMap(artistId => {
      const name = artistNameById.get(artistId);
      return name ? [{ id: artistId, name }] : [];
    });
  }, [currentSong, artistNameById, removedNowPlaying]);
  const playingAlbum = useMemo(() => {
    if (removedNowPlaying) {
      // Same rule as the song rows: a self-titled single shows no album.
      return removedNowPlaying.album &&
        removedNowPlaying.album !== removedNowPlaying.title
        ? { id: null, title: removedNowPlaying.album }
        : null;
    }
    if (!currentSong) return null;

    const release = releaseById.get(currentSong.releaseId);
    return release && release.title !== currentSong.title
      ? { id: release.id, title: release.title }
      : null;
  }, [currentSong, releaseById, removedNowPlaying]);
  const playingArtworkUri = removedNowPlaying?.artworkUri ?? currentArtworkUri;
  const hasTrack = Boolean(currentUri || removedNowPlaying);
  const { canSkipNext, canSkipPrevious } = skipControls(
    queueIndex,
    queueUris.length,
    repeatMode,
  );

  const displayedUri = currentUri;
  const displayedIsPlaying = isPlaying;
  const displayedIsLoading = isLoading;
  const displayedDuration = durationSeconds;
  const {
    currentSong: displayedSong,
    currentTitle: displayedTitleRaw,
    currentArtist: displayedArtistRaw,
  } = useMemo(
    () =>
      getCurrentTrackInfo(
        songs,
        displayedUri,
        artistNameById,
        displayedIsLoading,
      ),
    [songs, displayedUri, artistNameById, displayedIsLoading],
  );
  const displayedRemoved =
    displayedUri === currentUri ? removedNowPlaying : null;
  const displayedTitle = displayedRemoved?.title ?? displayedTitleRaw;
  const displayedArtist = displayedRemoved?.artist ?? displayedArtistRaw;
  const displayedArtistLinks = useMemo(() => {
    if (displayedRemoved || !displayedSong) return [];
    return displayedSong.artistIds.flatMap(artistId => {
      const name = artistNameById.get(artistId);
      return name ? [{ id: artistId, name }] : [];
    });
  }, [displayedRemoved, displayedSong, artistNameById]);
  const displayedAlbum = useMemo(() => {
    if (displayedRemoved) {
      return displayedRemoved.album &&
        displayedRemoved.album !== displayedRemoved.title
        ? { id: null, title: displayedRemoved.album }
        : null;
    }
    if (!displayedSong) return null;

    const release = releaseById.get(displayedSong.releaseId);
    return release && release.title !== displayedSong.title
      ? { id: release.id, title: release.title }
      : null;
  }, [displayedRemoved, displayedSong, releaseById]);
  const displayedIsFavorite = Boolean(
    displayedSong && favoriteSongIds.has(displayedSong.id),
  );
  const toggleFavorite =
    displayedSong && favoritesPlaylistId
      ? () => {
          const songId = displayedSong.id;
          const nextFavorite = !favoriteSongIds.has(songId);
          void (async () => {
            try {
              if (nextFavorite) {
                await addSongToPlaylist(db, songId, favoritesPlaylistId);
                onSnackbar(`${displayedTitle} added to Favorites`);
                noteFavoriteChange([songId], true);
              } else {
                await removeSongFromPlaylist(db, songId, favoritesPlaylistId);
                onSnackbar(`${displayedTitle} removed from Favorites`);
                noteFavoriteChange([songId], false);
              }
              void Haptics.selectionAsync();
            } catch (error) {
              console.warn('[Favorites] Could not update favorite', error);
              onSnackbar('Could not update Favorites');
            }
          })();
        }
      : undefined;
  const songByUri = useMemo(
    () => new Map(songs.map(song => [song.uri, song])),
    [songs],
  );
  const coverArtworkAt = useCallback(
    (index: number): string | null => {
      const uri = queueUris[index];
      if (!uri) return null;
      const song = songByUri.get(uri);
      return song
        ? (releaseById.get(song.releaseId)?.artworkUri ?? null)
        : null;
    },
    [queueUris, songByUri, releaseById],
  );
  const queueCovers = useMemo(
    () => ({
      uris: queueUris,
      index: queueIndex,
      wraps: repeatMode === 'all',
      coverAt: coverArtworkAt,
    }),
    [queueUris, queueIndex, repeatMode, coverArtworkAt],
  );
  /** A swipe landed. Loads at once: the finger is up and the cover at rest. */
  const settleCoverSlot = useCallback(
    (slot: number) => {
      if (slot >= 0) {
        void playQueueTrackAt(slot % queueUris.length, { skip: false });
      } else if (queueIndex > 0) {
        void playQueueTrackAt(0, { skip: false });
      } else {
        // Swiping back from the first song restarts it.
        void playPrevious({ restartCurrent: false });
      }
    },
    [playQueueTrackAt, playPrevious, queueIndex, queueUris.length],
  );

  const queueTracks = useMemo(() => {
    if (queueUris.length === 0) return [];
    return queueUris.slice(queueIndex + 1).flatMap((uri, index) => {
      const song = songByUri.get(uri);
      if (!song) return [];
      const displayInfo = getSongDisplayInfo(song, artistNameById);
      return [
        {
          queueIndex: queueIndex + index + 1,
          uri,
          title: displayInfo.title,
          artist: displayInfo.artist,
          artworkUri: releaseById.get(song.releaseId)?.artworkUri ?? null,
          durationSeconds: song.duration,
          // These got the ranking bonus, so the user can judge it.
          recommended: isSimilarQueue && recommendedIds.has(song.id),
        },
      ];
    });
  }, [
    queueUris,
    queueIndex,
    songByUri,
    artistNameById,
    releaseById,
    isSimilarQueue,
    recommendedIds,
  ]);

  const pausedTracks = useMemo(
    () =>
      pausedUris.flatMap((uri, index) => {
        const song = songByUri.get(uri);
        if (!song) return [];
        const displayInfo = getSongDisplayInfo(song, artistNameById);
        return [
          {
            queueIndex: index,
            uri,
            title: displayInfo.title,
            artist: displayInfo.artist,
            artworkUri: releaseById.get(song.releaseId)?.artworkUri ?? null,
            durationSeconds: song.duration,
            paused: true,
          },
        ];
      }),
    [pausedUris, songByUri, artistNameById, releaseById],
  );

  const expandedProgress = useSharedValue(0);
  // Screens behind must be current from the first frame that shows them.
  const [isRevealing, setIsRevealing] = useState(false);
  const isCovering = isPlayerExpanded && !isRevealing;
  useEffect(() => {
    setPlayerCovering(isCovering);
    return () => setPlayerCovering(false);
  }, [isCovering]);
  const finishClosing = useCallback(() => {
    setIsPlayerExpanded(false);
    setIsRevealing(false);
  }, []);
  const lyricsGuard = useRef<LyricsGuard>({ touching: false, close: null });

  const closePlayer = useCallback(() => {
    setIsRevealing(true);
    expandedProgress.value = withTiming(0, { duration: 220 }, finished => {
      if (finished) scheduleOnRN(finishClosing);
    });
  }, [expandedProgress, finishClosing]);
  const openArtist = useCallback(
    (artistId: string) => {
      closePlayer();
      router.push({ pathname: '/artists/[id]', params: { id: artistId } });
    },
    [closePlayer],
  );
  const openAlbum = useCallback(
    (releaseId: string) => {
      closePlayer();
      setAlbumFilter(releaseId);
      router.navigate('/songs');
    },
    [closePlayer],
  );
  const locateCurrentSong = useLocateCurrentSong();
  // Docked card above the tab bar, with the same insets and radius it always
  // had. The progress line is the only addition.
  const miniPlayerBottom = insets.bottom + TAB_BAR_HEIGHT + MINI_PLAYER_GAP;
  const miniPlayerTop = Math.max(
    0,
    layoutHeight - miniPlayerBottom - MINI_PLAYER_HEIGHT,
  );

  const playerAnimatedStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, expandedProgress.value));

    return {
      position: 'absolute',
      top: interpolate(progress, [0, 1], [miniPlayerTop, 0]),
      right: interpolate(progress, [0, 1], [8, 0]),
      height: Math.max(
        MINI_PLAYER_HEIGHT,
        interpolate(progress, [0, 1], [MINI_PLAYER_HEIGHT, layoutHeight]),
      ),
      left: interpolate(progress, [0, 1], [8, 0]),
      borderRadius: interpolate(progress, [0, 1], [radius.xl, 0]),
      overflow: 'hidden',
      backgroundColor: interpolateColor(
        progress,
        [0, 1],
        [colors.surfaceContainerHigh, colors.background],
      ),
    };
  });
  const playerContentAnimatedStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, expandedProgress.value));
    return {
      opacity: interpolate(progress, [0, 0.35, 1], [1, 0, 0]),
    };
  });
  const fullPlayerContentAnimatedStyle = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, expandedProgress.value));
    return {
      opacity: interpolate(progress, [0, 0.55, 1], [0, 0, 1]),
    };
  });

  // A drag on the up next sheet scrolls it and must not collapse the player.
  const isTouchingQueue = useRef(false);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => {
          if (!currentUri || isTouchingQueue.current) return false;
          // A touch on the lyrics scrolls them.
          if (lyricsGuard.current.touching) return false;
          if (gesture.x0 >= windowWidth - 32) return false;
          if (!isPlayerExpanded) {
            return (
              gesture.dy < -8 && Math.abs(gesture.dy) > Math.abs(gesture.dx)
            );
          }

          return gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx);
        },
        onPanResponderGrant: () => {
          if (isPlayerExpanded) setIsRevealing(true);
        },
        onPanResponderMove: (_event, gesture) => {
          const travelDistance = Math.max(
            1,
            layoutHeight - miniPlayerBottom - MINI_PLAYER_HEIGHT,
          );
          expandedProgress.value = isPlayerExpanded
            ? Math.max(0, 1 - gesture.dy / travelDistance)
            : Math.min(1, Math.max(0, -gesture.dy / travelDistance));
        },
        onPanResponderRelease: (_event, gesture) => {
          if (isPlayerExpanded) {
            if (gesture.dy > 72 || gesture.vy > 0.65) {
              expandedProgress.value = withTiming(
                0,
                { duration: 220 },
                finished => {
                  if (finished) runOnJS(finishClosing)();
                },
              );
            } else {
              expandedProgress.value = withTiming(1, { duration: 240 });
              setIsRevealing(false);
            }
            return;
          }

          if (gesture.dy < -72 || gesture.vy < -0.65) {
            expandedProgress.value = withTiming(1, { duration: 240 });
            setIsPlayerExpanded(true);
          } else {
            expandedProgress.value = withTiming(0, { duration: 160 });
          }
        },
        onPanResponderTerminate: () => {
          setIsRevealing(false);
          expandedProgress.value = withTiming(isPlayerExpanded ? 1 : 0, {
            duration: 180,
          });
        },
      }),
    [
      currentUri,
      expandedProgress,
      finishClosing,
      isPlayerExpanded,
      layoutHeight,
      miniPlayerBottom,
      windowWidth,
    ],
  );

  useEffect(() => {
    if (Platform.OS !== 'android' || !isPlayerExpanded) return;

    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        // Back leaves the lyrics first, then the player.
        if (lyricsGuard.current.close) {
          lyricsGuard.current.close();
          return true;
        }
        closePlayer();
        return true;
      },
    );

    return () => subscription.remove();
  }, [closePlayer, isPlayerExpanded]);

  useEffect(() => {
    if (!playbackError) return;
    onSnackbar(playbackError.message);
    if (playbackError.uri) void removeMissingSong(playbackError.uri);
    clearPlaybackError();
  }, [playbackError, onSnackbar, clearPlaybackError, removeMissingSong]);

  if (Platform.OS !== 'android') return null;

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        {
          zIndex: 100,
        },
        playerAnimatedStyle,
      ]}
    >
      <Animated.View
        pointerEvents={isPlayerExpanded ? 'none' : 'auto'}
        style={[{ flex: 1 }, playerContentAnimatedStyle]}
      >
        <HeldWhileHidden hidden={isCovering}>
          <MiniPlayerContent
            title={hasTrack ? playingTitle : 'Nothing playing'}
            artist={hasTrack ? playingArtist : 'Choose a song to start'}
            artworkUri={playingArtworkUri}
            isPlaying={isPlaying}
            hasTrack={hasTrack}
            isSimilarQueue={isSimilarQueue}
            durationSeconds={durationSeconds}
            onToggle={togglePlayback}
            onNext={playNext}
            canSkipNext={canSkipNext}
            onSearch={openSearch}
            onLocate={locateCurrentSong}
            onExpand={() => {
              expandedProgress.value = withTiming(1, { duration: 240 });
              setIsPlayerExpanded(true);
            }}
            iconColor={colors.onSurface}
            rippleColor={rippleColor}
          />
        </HeldWhileHidden>
      </Animated.View>
      <Animated.View
        pointerEvents={isPlayerExpanded ? 'auto' : 'none'}
        style={[
          {
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          },
          fullPlayerContentAnimatedStyle,
        ]}
      >
        <FullPlayer
          isExpanded={isPlayerExpanded}
          title={displayedTitle}
          song={displayedRemoved ? undefined : (displayedSong ?? undefined)}
          artist={displayedArtist}
          artistLinks={displayedArtistLinks}
          album={displayedAlbum}
          artworkUri={playingArtworkUri}
          trackKey={displayedUri}
          queueCovers={queueCovers}
          onSettleSlot={settleCoverSlot}
          queueLabel={queueLabel}
          artworkSize={Math.min(windowWidth - 64, layoutHeight * 0.44)}
          isPlaying={displayedIsPlaying}
          isShuffling={isShuffling}
          repeatMode={repeatMode}
          // The library's figure shows at once; the engine's arrives after loading.
          durationSeconds={displayedSong?.duration ?? displayedDuration}
          onShuffle={toggleShuffle}
          onLoop={toggleLoop}
          onPrevious={() => void playPrevious()}
          onToggle={() => void togglePlayback()}
          onNext={() => void playNext()}
          canSkipPrevious={canSkipPrevious}
          canSkipNext={canSkipNext}
          onSeek={seekTo}
          lyricsGuard={lyricsGuard}
          onCollapse={closePlayer}
          onAddToPlaylist={
            displayedSong ? () => onAddToPlaylist(displayedSong.id) : undefined
          }
          isFavorite={displayedIsFavorite}
          onToggleFavorite={toggleFavorite}
          onPlaySimilar={currentUri ? playSimilarFromCurrent : undefined}
          isSimilarQueue={isSimilarQueue}
          onStopSimilar={stopSimilarQueue}
          notice={
            similarNotice && similarNotice.uri === currentUri
              ? similarNotice.text
              : undefined
          }
          onOpenArtist={openArtist}
          onOpenAlbum={openAlbum}
          queueTracks={queueTracks}
          pausedTracks={pausedTracks}
          onQueueTouch={isTouching => {
            isTouchingQueue.current = isTouching;
          }}
          onSelectQueueTrack={index => {
            void playQueueTrackAt(index);
          }}
          colors={colors}
          rippleColor={rippleColor}
        />
      </Animated.View>
    </Animated.View>
  );
}

/** iOS accessory player; subscribes to audio state on its own. */
export function MiniPlayerAccessory() {
  const {
    currentUri,
    isPlaying,
    isLoading,
    durationSeconds,
    repeatMode,
    queueUris,
    queueIndex,
    togglePlayback,
    playNext,
    isSimilarQueue,
  } = useAudio();
  const { songs, artistNameById, releaseById, removedNowPlaying } =
    useMusicLocations();
  const { colors, rippleColor } = useMaterialTheme();
  const { currentSong, currentTitle, currentArtist } = useMemo(
    () => getCurrentTrackInfo(songs, currentUri, artistNameById, isLoading),
    [songs, currentUri, artistNameById, isLoading],
  );
  const playingTitle = removedNowPlaying?.title ?? currentTitle;
  const playingArtist = removedNowPlaying?.artist ?? currentArtist;
  const currentArtworkUri = currentSong
    ? (releaseById.get(currentSong.releaseId)?.artworkUri ?? null)
    : null;
  const playingArtworkUri = removedNowPlaying?.artworkUri ?? currentArtworkUri;
  const hasTrack = Boolean(currentUri || removedNowPlaying);
  const { canSkipNext } = skipControls(
    queueIndex,
    queueUris.length,
    repeatMode,
  );
  const locateCurrentSong = useLocateCurrentSong();

  return (
    <MiniPlayer
      title={hasTrack ? playingTitle : 'Nothing playing'}
      artist={hasTrack ? playingArtist : 'Choose a song to start'}
      artworkUri={playingArtworkUri}
      isPlaying={isPlaying}
      hasTrack={hasTrack}
      isSimilarQueue={isSimilarQueue}
      durationSeconds={durationSeconds}
      onToggle={togglePlayback}
      onNext={playNext}
      canSkipNext={canSkipNext}
      onSearch={openSearch}
      onLocate={locateCurrentSong}
      iconColor={colors.onSurface}
      rippleColor={rippleColor}
    />
  );
}
