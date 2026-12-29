ALTER TABLE `song_playlists` ADD `position` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `song_playlists`
SET `position` = (
	SELECT COUNT(*) - 1
	FROM `song_playlists` AS earlier
	WHERE earlier.`playlist_id` = `song_playlists`.`playlist_id`
		AND earlier.`rowid` <= `song_playlists`.`rowid`
);
