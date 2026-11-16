// NAMWALL Edition Copyright (c) 2026 NAMWALL — MPL-2.0 (https://mozilla.org/MPL/2.0/)
// 사이트 부트스트랩 — 설정·게시판 목록·내 프로필을 한 번에 (비공개 게시판은 관리자에게만)
// 사이트 공개 설정(siteAccess)이 잠겨 있으면 잠금 화면에 필요한 최소 정보만 준다.
import { isOwner, getSiteAccess } from "../modules/guard.js";

// 잠긴 사이트의 방문자에게도 보여줄 설정 — 잠금 화면의 제목·테마용
const LOCKED_SETTING_KEYS = ["title", "design", "headerFontFamily", "homeShowLogin", "siteAccess"];

export async function boot(ctx, args) {
  const owner = await isOwner(ctx);
  const access = await getSiteAccess(ctx);

  const settings = {};
  for (const row of (await ctx.sql`SELECT key, value FROM settings`).rows) {
    settings[row.key] = row.value;
  }
  delete settings.siteCodeHash;
  delete settings.siteCodeToken;
  if (!owner) delete settings.ownerMemberId;

  let me = null;
  if (ctx.member) {
    const { rows } = await ctx.sql`SELECT nickname FROM profiles WHERE member_id = ${ctx.member.id}`;
    me = {
      id: ctx.member.id,
      nickname: rows.length ? rows[0].nickname : null
    };
  }

  const allowed = owner
    || access.mode === "public"
    || (access.mode === "member" && !!ctx.member)
    || (access.mode === "code" && !!access.token && String((args && args.siteToken) || "") === access.token);

  if (!allowed) {
    for (const key of Object.keys(settings)) {
      if (!LOCKED_SETTING_KEYS.includes(key)) delete settings[key];
    }
    return { settings, boards: [], me, owner: false, isNew: false, access: { mode: access.mode, allowed: false } };
  }

  const boards = owner
    ? (await ctx.sql`SELECT * FROM boards ORDER BY menu_order, id LIMIT 200`).rows
    : (await ctx.sql`SELECT * FROM boards WHERE is_public = 1 ORDER BY menu_order, id LIMIT 200`).rows;

  // 새 사이트: 제목이 없고 게시판이 하나도 없음 (비공개 게시판까지 센다 — 방문자에게는 참/거짓만 알린다)
  const { rows: counted } = await ctx.sql`SELECT COUNT(*) AS n FROM boards`;
  const isNew = !String(settings.title || "").trim() && Number(counted[0].n) === 0;

  return { settings, boards, me, owner, isNew, access: { mode: access.mode, allowed: true } };
}

// 비밀번호 입장 — 비밀번호가 맞으면 이후 쿼리에 실어 보낼 토큰(siteToken)을 준다
export async function verifyCode(ctx, args) {
  const code = String((args && args.code) || "");
  if (!code) ctx.fail("INVALID_REQUEST", "비밀번호를 입력해 주세요.");
  const { rows } = await ctx.sql`SELECT key, value FROM settings WHERE key IN ('siteCodeHash', 'siteCodeToken')`;
  const map = {};
  for (const row of rows) map[row.key] = row.value;
  if (!map.siteCodeHash) ctx.fail("NOT_FOUND", "비밀번호 입장이 설정되지 않은 사이트입니다.");
  if (!(await ctx.passwords.verify(code, map.siteCodeHash, "siteCode"))) {
    ctx.fail("ACCESS_DENIED", "비밀번호가 일치하지 않습니다.", { wrong: true });
  }
  return { token: map.siteCodeToken || "" };
}
