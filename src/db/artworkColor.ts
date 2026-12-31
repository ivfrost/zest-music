import type { LibraryDatabase } from '@/db/library';
import * as schema from '@/db/schema';
import { and, eq, isNotNull } from 'drizzle-orm';

/** Null when no release with this cover has a computed color yet. */
export async function readArtworkColor(
  db: LibraryDatabase,
  artworkUri: string,
): Promise<string | null> {
  const [row] = await db
    .select({ artworkColor: schema.releases.artworkColor })
    .from(schema.releases)
    .where(
      and(
        eq(schema.releases.artworkUri, artworkUri),
        isNotNull(schema.releases.artworkColor),
      ),
    )
    .limit(1);
  return row?.artworkColor ?? null;
}

/** Matching on the cover, so a result for a replaced one changes nothing. */
export async function writeArtworkColor(
  db: LibraryDatabase,
  artworkUri: string,
  artworkColor: string,
): Promise<void> {
  await db
    .update(schema.releases)
    .set({ artworkColor })
    .where(eq(schema.releases.artworkUri, artworkUri));
}
