import type { Member } from './store.ts';

export interface GoogleClaims {
  aud: string; iss: string; sub: string; exp: string; email: string; email_verified: string;
}

const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

export function claimsAreValid(claims: GoogleClaims, clientId: string, now: Date): boolean {
  return Boolean(clientId) && claims.aud === clientId
    && ISSUERS.includes(claims.iss)
    && Number(claims.exp) * 1000 > now.getTime()
    && claims.email_verified === 'true'
    && Boolean(claims.sub);
}

/** sub가 등록된 뒤에는 이메일만 같은 다른 계정을 받지 않는다. */
export function findMember(members: Member[], claims: GoogleClaims): Member | null {
  return members.find((member) => member.sub === claims.sub)
    ?? members.find((member) => !member.sub && member.email.toLowerCase() === claims.email.toLowerCase())
    ?? null;
}
