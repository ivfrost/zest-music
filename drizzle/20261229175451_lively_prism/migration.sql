ALTER TABLE `playlists` ADD `is_favorites` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
UPDATE `playlists`
SET `is_favorites` = 1
WHERE `id` = (
	SELECT `id` FROM `playlists`
	WHERE lower(`title`) = 'favorites'
	ORDER BY `rowid`
	LIMIT 1
);
--> statement-breakpoint
INSERT INTO `playlists` (`id`, `title`, `cover_icon`, `cover_color`, `is_favorites`)
SELECT 'favorites', 'Favorites', 'star', 'ochre', 1
WHERE NOT EXISTS (SELECT 1 FROM `playlists` WHERE `is_favorites` = 1);
