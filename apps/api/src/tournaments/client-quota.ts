/**
 * Part d'un client sur une fenêtre de temps, en mémoire seulement : comme la limite de débit, rien
 * n'est écrit (aucune adresse IP en base, D21). Un redémarrage remet les compteurs à zéro.
 */
export class ClientQuota {
  private readonly entries = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Prend une place et rend de quoi la libérer, ou `undefined` si la part est épuisée. */
  take(key: string): (() => void) | undefined {
    const now = this.now();
    if (this.entries.size >= 5_000) {
      for (const [k, e] of this.entries) if (e.resetAt <= now) this.entries.delete(k);
    }
    let entry = this.entries.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + this.windowMs };
      this.entries.set(key, entry);
    }
    if (entry.count >= this.limit) return undefined;
    entry.count += 1;
    const taken = entry;
    return () => {
      taken.count -= 1;
    };
  }
}
