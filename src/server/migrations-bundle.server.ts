/**
 * Migrations SQL embarquées dans le build.
 *
 * Le Worker déployé n'a pas accès au dépôt, mais il possède le `DATABASE_URL`
 * d'exécution. Ce module rend les migrations disponibles à l'endpoint
 * `/api/admin-migrate` sans lecture de fichiers au runtime.
 */
const modules = import.meta.glob("../../migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export type BundledMigration = { name: string; sql: string };

export function bundledAppMigrations(): BundledMigration[] {
  return Object.entries(modules)
    .map(([path, sql]) => ({
      name: path.split("/").pop() ?? path,
      sql,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
