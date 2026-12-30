import { getCurrentTrackInfo, getSongDisplayInfo } from '@/audio/trackHelpers';
import { FullPlayer } from '@/components/player/FullPlayer';
import type { LyricsGuard } from './LyricsOverlay';
import { MiniPlayer, MiniPlayerContent } from '@/components/player/MiniPlayer';
import { addSongToPlaylist, removeSongFromPlaylist } from '@/db/library';
import { useAudio, useAudioActions } from '@/hooks/useAudio';
import { useRecommendedSongIds } from '@/hooks/useDiscover';
import { useFavorites } from '@/hooks/useFavorites';
import { useFavoriteSync } from '@/hooks/useListenBrainz';
import { useMaterialTheme } from '@/hooks/useMaterialTheme';
import useMusicLocations from '@/hooks/useMusicLocation';
import { useLibraryDatabase } from '@/hooks/usePlaylists';
import { useSimilarQueue } from '@/hooks/useSimilarQueue';
import { setAlbumFilter } from '@/lib/albumFilter';
import {
  MINI_PLAYER_GAP,
  MINI_PLAYER_HEIGHT,
  TAB_BAR_HEIGHT,
} from '@/lib/layout';
import { requestLocateSong } from '@/lib/locateSong';
import { openSearch } from '@/lib/searchOverlay';
import { radius } from '@/theme';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
      if (result.kind === 'none') setNoSimilarUri(currentUri);
    });
  }, [currentUri, playSimilar]);
  // Keyed by track, so the notice never carries over to another song.
  const [noSimilarUri, setNoSimilarUri] = useState<string | null>(null);
  useEffect(() => {
    if (!noSimilarUri) return;
    const timer = setTimeout(() => setNoSimilarUri(null), 2500);
    return () => clearTimeout(timer);
  }, [noSimilarUri]);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();

  // Swipe bursts update the engine immediately so the next track starts at
  // once. Controls freeze on the previously displayed track until the burst
  // settles, then sync once to the latest state.
  const latestPlaybackRef = useRef({
    uri: currentUri,
    isPlaying,
    isLoading,
    duration: durationSeconds,
  });
  latestPlaybackRef.current = {
    uri: currentUri,
    isPlaying,
    isLoading,
    duration: durationSeconds,
  };
  const [displayedPlayback, setDisplayedPlayback] = useState(
    latestPlaybackRef.current,
  );
  const [isSwipeSettling, setIsSwipeSettling] = useState(false);
  const swipeSettleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (swipeSettleTimer.current) return;
    setDisplayedPlayback(prev =>
      prev.uri === currentUri &&
      prev.isPlaying === isPlaying &&
      prev.isLoading === isLoading &&
      prev.duration === durationSeconds
        ? prev
        : { uri: currentUri, isPlaying, isLoading, duration: durationSeconds },
    );
  }, [currentUri, isPlaying, isLoading, durationSeconds]);

  const handleCoverSwipeCommit = useCallback(() => {
    if (swipeSettleTimer.current) clearTimeout(swipeSettleTimer.current);
    setIsSwipeSettling(true);
    swipeSettleTimer.current = setTimeout(() => {
      swipeSettleTimer.current = null;
      setDisplayedPlayback(latestPlaybackRef.current);
      setIsSwipeSettling(false);
    }, 320);
  }, []);

  useEffect(
    () => () => {
      if (swipeSettleTimer.current) clearTimeout(swipeSettleTimer.current);
    },
    [],
  );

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
  const canSkipNext =
    hasTrack &&
    queueIndex >= 0 &&
    (queueIndex < queueUris.length - 1 || repeatMode === 'all');

  const displayedUri = displayedPlayback.uri;
  const displayedIsPlaying = displayedPlayback.isPlaying;
  const displayedIsLoading = displayedPlayback.isLoading;
  const displayedDuration = displayedPlayback.duration;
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
  const previousCover = useMemo(() => {
    if (!hasTrack) return null;
    if (queueIndex > 0) {
      return {
        artworkUri: coverArtworkAt(queueIndex - 1),
        trackKey: queueUris[queueIndex - 1] ?? `prev-${queueIndex - 1}`,
      };
    }
    // playPrevious restarts the current track at the start of the queue.
    return {
      artworkUri: playingArtworkUri ?? null,
      trackKey: `${currentUri ?? 'current'}#restart`,
    };
  }, [
    hasTrack,
    queueIndex,
    coverArtworkAt,
    queueUris,
    currentUri,
    playingArtworkUri,
  ]);
  const nextCover = useMemo(() => {
    if (!hasTrack || queueIndex < 0 || queueUris.length === 0) return null;
    const nextIndex =
      queueIndex + 1 < queueUris.length
        ? queueIndex + 1
        : repeatMode === 'all'
          ? 0
          : -1;
    if (nextIndex < 0) return null;
    const currentKey = queueUris[queueIndex] ?? currentUri ?? 'current';
    const nextKey = queueUris[nextIndex] ?? `next-${nextIndex}`;
    return {
      artworkUri: coverArtworkAt(nextIndex),
      trackKey: nextKey === currentKey ? `${nextKey}#repeat` : nextKey,
    };
  }, [hasTrack, queueIndex, queueUris, repeatMode, coverArtworkAt, currentUri]);
  // Keep nearby covers decoded so fast swipes show the neighbor immediately.
  const nearbyArtworkUris = useMemo(() => {
    if (!hasTrack || queueIndex < 0 || queueUris.length === 0) return [];
    const uris = new Set<string>();
    for (let offset = -2; offset <= 6; offset += 1) {
      const targetIndex = queueIndex + offset;
      let index = targetIndex;
      if (repeatMode === 'all' && targetIndex >= queueUris.length) {
        index = targetIndex % queueUris.length;
      }
      if (index < 0 || index >= queueUris.length) continue;
      const artworkUri = coverArtworkAt(index);
      if (artworkUri) uris.add(artworkUri);
    }
    if (playingArtworkUri) uris.add(playingArtworkUri);
    return [...uris];
  }, [
    hasTrack,
    queueIndex,
    queueUris.length,
    repeatMode,
    coverArtworkAt,
    playingArtworkUri,
  ]);

  useEffect(() => {
    if (nearbyArtworkUris.length === 0) return;
    void Image.prefetch(nearbyArtworkUris, {
      cachePolicy: 'memory-disk',
    }).catch(() => {});
  }, [nearbyArtworkUris]);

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
  const lyricsGuard = useRef<LyricsGuard>({ touching: false, close: null });

  const closePlayer = useCallback(() => {
    expandedProgress.value = withTiming(0, { duration: 220 }, finished => {
      if (finished) scheduleOnRN(setIsPlayerExpanded, false);
    });
  }, [expandedProgress]);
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
  const locateCurrentSong = useCallback(() => {
    if (!currentUri) return;
    setAlbumFilter(null);
    requestLocateSong(currentUri);
    router.navigate('/songs');
  }, [currentUri]);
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

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) => {
          if (!currentUri) return false;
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
                  if (finished) runOnJS(setIsPlayerExpanded)(false);
                },
              );
            } else {
              expandedProgress.value = withTiming(1, { duration: 240 });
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
          expandedProgress.value = withTiming(isPlayerExpanded ? 1 : 0, {
            duration: 180,
          });
        },
      }),
    [
      currentUri,
      expandedProgress,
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
        expandedProgress.value = withTiming(0, { duration: 220 }, finished => {
          if (finished) scheduleOnRN(setIsPlayerExpanded, false);
        });
        return true;
      },
    );

    return () => subscription.remove();
  }, [expandedProgress, isPlayerExpanded]);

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
        <MiniPlayerContent
          title={hasTrack ? playingTitle : 'Nothing playing'}
          artist={hasTrack ? playingArtist : 'Choose a song to start'}
          artworkUri={playingArtworkUri}
          isPlaying={isPlaying}
          isLoading={isLoading}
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
          artist={displayedArtist}
          artistLinks={displayedArtistLinks}
          album={displayedAlbum}
          artworkUri={playingArtworkUri}
          previousCover={previousCover}
          nextCover={nextCover}
          queueLabel={queueLabel}
          trackKey={currentUri}
          artworkSize={Math.min(windowWidth - 64, layoutHeight * 0.44)}
          isPlaying={displayedIsPlaying}
          isLoading={displayedIsLoading}
          isShuffling={isShuffling}
          repeatMode={repeatMode}
          durationSeconds={displayedDuration}
          onShuffle={toggleShuffle}
          onLoop={toggleLoop}
          onPrevious={() => void playPrevious()}
          onSwipePrevious={() => void playPrevious({ restartCurrent: false })}
          onToggle={() => void togglePlayback()}
          onNext={() => void playNext()}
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
            noSimilarUri && noSimilarUri === currentUri
              ? 'No similar songs found'
              : undefined
          }
          onOpenArtist={openArtist}
          onOpenAlbum={openAlbum}
          queueTracks={queueTracks}
          pausedTracks={pausedTracks}
          onSelectQueueTrack={index => {
            void playQueueTrackAt(index);
          }}
          progressFrozen={isSwipeSettling}
          onCoverSwipeCommit={handleCoverSwipeCommit}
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
  const canSkipNext =
    hasTrack &&
    queueIndex >= 0 &&
    (queueIndex < queueUris.length - 1 || repeatMode === 'all');
  const locateCurrentSong = () => {
    if (!currentUri) return;
    setAlbumFilter(null);
    requestLocateSong(currentUri);
    router.navigate('/songs');
  };

  return (
    <MiniPlayer
      title={hasTrack ? playingTitle : 'Nothing playing'}
      artist={hasTrack ? playingArtist : 'Choose a song to start'}
      artworkUri={playingArtworkUri}
      isPlaying={isPlaying}
      isLoading={isLoading}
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
