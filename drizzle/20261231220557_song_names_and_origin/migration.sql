CREATE TABLE `song_names` (
	`uri` text PRIMARY KEY,
	`artist` text NOT NULL,
	`title` text NOT NULL,
	`artist_musicbrainz_id` text,
	`status` text NOT NULL,
	`edited` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `song_origin` (
	`uri` text PRIMARY KEY,
	`original_title` text NOT NULL,
	`channel` text,
	`upload_date` text,
	`site` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `songs` ADD `file_name` text;--> statement-breakpoint
ALTER TABLE `songs` ADD `tag_title` text;--> statement-breakpoint
ALTER TABLE `songs` ADD `artist_source` text;--> statement-breakpoint
ALTER TABLE `songs` ADD `codec` text;--> statement-breakpoint
ALTER TABLE `songs` ADD `bitrate` integer;--> statement-breakpoint
ALTER TABLE `songs` ADD `sample_rate` integer;--> statement-breakpoint
ALTER TABLE `songs` ADD `bit_depth` integer;