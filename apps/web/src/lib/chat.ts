import {
  DESCRIPTION_MAX,
  formatAnnouncement,
  formatBracketResults,
  formatBracketRound,
  formatDescription,
  formatLeagueResults,
  formatLeagueRound,
  formatPhaseResults,
  formatPhaseRound,
  formatRegistrations,
  formatStandings,
  type League,
  type Names,
  type ResolvedBracket,
} from '@iamin/engine';
import { isBracketView, isPhasesView, type DrawView, type Tournament } from '../api/types';
import { formatShortWhen } from './datetime';
import type { I18n } from './i18n';
import { bracketRoundLabel, phaseName } from './labels';

export interface ChatChoice {
  key: string;
  label: string;
  text: string;
}

/** Identifiant du joueur → pseudo (les remplacés y restent : d'anciens scores les citent). */
export function namesOf(draw: DrawView | undefined, t: Tournament): Names {
  const names: Record<string, string> = {};
  for (const r of t.registrations) names[r.id] = r.platoName;
  for (const p of draw?.players ?? []) names[p.id] = p.platoName;
  return names;
}

/**
 * Les messages que l'admin peut copier dans le chat Plato. Le texte vient du moteur
 * (`@iamin/engine`) : pseudos nettoyés, trois lignes au plus, texte brut. Les noms du menu
 * suivent la langue de l'écran.
 */
export function chatChoices(
  tournament: Tournament,
  draw: DrawView | undefined,
  t: I18n['t'],
  /** Lien d'inscription des joueurs : sans lui, pas d'annonce. */
  signUpUrl?: string,
): ChatChoice[] {
  const names = namesOf(draw, tournament);
  const byStatus = (s: string) =>
    tournament.registrations.filter((r) => r.status === s).map((r) => r.platoName);
  const choices: ChatChoice[] = [
    {
      key: 'registrations',
      label: t('chat.registrations'),
      text: formatRegistrations({
        title: tournament.name,
        accepted: byStatus('ACCEPTED'),
        waitlist: byStatus('WAITLIST'),
        capacity: tournament.capacity,
        locale: tournament.language,
      }),
    },
  ];
  if (signUpUrl && !draw && tournament.status === 'REGISTRATION') {
    choices.unshift(
      {
        key: 'announcement',
        label: t('chat.announcement'),
        text: formatAnnouncement({
          title: tournament.name,
          url: signUpUrl,
          locale: tournament.language,
        }),
      },
      {
        key: 'description',
        label: t('chat.description', { max: DESCRIPTION_MAX }),
        text: formatDescription({
          title: tournament.name,
          when:
            tournament.startsAt === null
              ? undefined
              : formatShortWhen(tournament.startsAt, tournament.language),
          url: signUpUrl,
          locale: tournament.language,
        }),
      },
    );
  }
  if (!draw) return choices;

  if (isPhasesView(draw)) {
    const resolved = { phases: draw.phases, champion: draw.champion, walkovers: draw.walkovers };
    for (let phase = 1; phase <= draw.phases.length; phase += 1) {
      const name = phaseName(phase, draw.phases.length, t);
      choices.push({
        key: `vs-${phase}`,
        label: t('chat.vs', { name }),
        text: formatPhaseRound(resolved, phase, names, tournament.name, tournament.language),
      });
      choices.push({
        key: `results-${phase}`,
        label: t('chat.results', { name }),
        text: formatPhaseResults(resolved, phase, names, tournament.name, tournament.language),
      });
    }
    return choices;
  }

  if (isBracketView(draw)) {
    const resolved: ResolvedBracket = {
      rounds: draw.bracket.rounds,
      champion: draw.champion,
      podium: draw.podium,
      complete: draw.status === 'FINISHED',
    };
    const total = resolved.rounds.length;
    for (let round = 1; round <= total; round += 1) {
      const name = bracketRoundLabel(resolved.rounds, round - 1, t);
      choices.push({
        key: `vs-${round}`,
        label: t('chat.vs', { name }),
        text: formatBracketRound(resolved, round, names, tournament.name, tournament.language),
      });
      choices.push({
        key: `results-${round}`,
        label: t('chat.results', { name }),
        text: formatBracketResults(
          resolved,
          round,
          names,
          tournament.name,
          tournament.language,
          draw.rewards,
        ),
      });
    }
    return choices;
  }

  const league: League = {
    seed: draw.seed ?? '',
    draw: draw.initialPlayers,
    legs: draw.schedule.legs,
    rounds: draw.schedule.rounds,
    rests: draw.schedule.rests,
  };
  for (let round = 1; round <= league.rounds.length; round += 1) {
    const name = t('chat.round', { n: round });
    choices.push({
      key: `vs-${round}`,
      label: t('chat.vs', { name }),
      text: formatLeagueRound(league, round, names, tournament.name, tournament.language),
    });
    choices.push({
      key: `results-${round}`,
      label: t('chat.results', { name }),
      text: formatLeagueResults(
        league,
        draw.scores,
        round,
        names,
        tournament.name,
        tournament.language,
      ),
    });
  }
  choices.push({
    key: 'standings',
    label: t('chat.standings'),
    text: formatStandings(
      draw.standings,
      names,
      tournament.name,
      tournament.language,
      draw.rewards,
    ),
  });
  return choices;
}

/** Copie dans le presse-papiers ; `false` si le navigateur le refuse (page non sécurisée, etc.). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
