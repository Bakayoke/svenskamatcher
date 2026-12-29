export type Team = {
  teamImageUrl: string
  teamImageAlt: string
  name: string
}

export type Game = {
  gameId: number
  homeTeam: Team
  awayTeam: Team
  score: { home: number; away: number }
  date: string
  dateFormatted: string
  location: string
  referees: unknown[]
  note: string
  status: number
  url: string
  homeTeamClubAssociationId: number
  awayTeamClubAssociationId: number
}

export type Competition = {
  competitionId: number
  name: string
  genderId: number
  genderName: string
  ageCategoryId: number
  ageCategoryName: string
  games: Game[]
}

export type MatchesPayload = {
  associationId: number
  date: string
  competitions: Competition[]
  meta?: {
    from: string
    to: string
    days: number
    source: string
    cachedTtlSeconds: number
    maxRangeDays: number
  }
}

/** Observed status values from svenskfotboll.se – incomplete mapping */
/** SvFF reports finished matches as 4 (1 is kept for older payloads). */
export function isFinishedStatus(status: number): boolean {
  return status === 1 || status === 4
}

/** Label for matches that are not live; live ones use phaseLabel. */
export function statusLabel(status: number): string {
  switch (status) {
    case 0:
      return 'Inställd'
    case 1:
    case 4:
      return 'Slut'
    case 2:
    case 3:
      // Still "in play" long after kickoff: the match never got a result.
      return 'Inget resultat'
    case 5:
      return 'Kommande'
    default:
      return `Status ${status}`
  }
}

export function matchUrl(path: string): string {
  if (path.startsWith('http')) return path
  return `https://www.svenskfotboll.se${path}`
}
