// custombinds_subworker.fixed.js
const { parentPort, workerData } = require("worker_threads")

async function checkOwnership(robloxId, assetId) {
  try {
    const res = await fetch(`https://inventory.roblox.com/v1/users/${robloxId}/items/Asset/${assetId}`)
    if (!res.ok) return false
    const data = await res.json()
    return Array.isArray(data.data) && data.data.length > 0
  } catch {
    return false
  }
}

async function checkBadge(robloxId, badgeId) {
  try {
    const res = await fetch(`https://badges.roblox.com/v1/users/${robloxId}/badges/awarded-dates?badgeIds=${badgeId}`)
    if (!res.ok) return false
    const data = await res.json()
    return Array.isArray(data.data) && data.data.length > 0
  } catch {
    return false
  }
}

async function checkGamepass(robloxId, gamepassId) {
  try {
    const res = await fetch(`https://inventory.roblox.com/v1/users/${robloxId}/items/GamePass/${gamepassId}`)
    if (!res.ok) return false
    const data = await res.json()
    return Array.isArray(data.data) && data.data.length > 0
  } catch {
    return false
  }
}

/**
 * Evaluate a Lua-style expression against userGroups and robloxId.
 * Supported functions/keywords:
 *  - HasRank(groupId, rankId)
 *  - InGroup(groupId) / IsInGroup(groupId)
 *  - GetRankInGroup(groupId)
 *  - IsVerified
 *  - HasAsset(assetId)
 *  - HasBadge(badgeId)
 *  - HasGamepass(gamepassId)
 *
 * Security:
 *  - After replacing known tokens the expression is validated: if any unknown letters remain,
 *    evaluation is aborted (returns false).
 *  - This reduces risk of arbitrary identifier eval/injection.
 */
async function evaluateLogic(origExpr, userGroups, robloxId) {
  if (typeof origExpr !== "string") return false
  let expr = origExpr.trim()

  // Map groupId => rank (string keys)
  const groupMap = new Map(userGroups.map((g) => [String(g.Id), Number(g.Rank)]))

  // ---------------------------
  // 1) Async checks: find and resolve all HasAsset/HasBadge/HasGamepass
  // ---------------------------
  const asyncChecks = []
  // correct regex: escape parentheses
  const assetRegex = /HasAsset\(\s*(\d+)\s*\)/g
  const badgeRegex = /HasBadge\(\s*(\d+)\s*\)/g
  const gamepassRegex = /HasGamepass\(\s*(\d+)\s*\)/g

  let m
  while ((m = assetRegex.exec(expr)) !== null) {
    asyncChecks.push({ type: "asset", id: m[1], full: m[0] })
  }
  while ((m = badgeRegex.exec(expr)) !== null) {
    asyncChecks.push({ type: "badge", id: m[1], full: m[0] })
  }
  while ((m = gamepassRegex.exec(expr)) !== null) {
    asyncChecks.push({ type: "gamepass", id: m[1], full: m[0] })
  }

  // Resolve all async checks in parallel
  const asyncResults = await Promise.all(
    asyncChecks.map(async (c) => {
      try {
        if (c.type === "asset") {
          const r = await checkOwnership(robloxId, c.id)
          return { ...c, result: !!r }
        } else if (c.type === "badge") {
          const r = await checkBadge(robloxId, c.id)
          return { ...c, result: !!r }
        } else if (c.type === "gamepass") {
          const r = await checkGamepass(robloxId, c.id)
          return { ...c, result: !!r }
        }
      } catch {
        return { ...c, result: false }
      }
    }),
  )

  // Replace all occurrences with literal true/false (text)
  for (const { full, result } of asyncResults) {
    // Use split/join to replace all exact substring occurrences (avoids regex-escape issues)
    expr = expr.split(full).join(result ? "true" : "false")
  }

  // ---------------------------
  // 2) Sync replacements (no stringifying booleans)
  //    - HasRank(groupId, rankId) -> true/false
  //    - InGroup(groupId) / IsInGroup(groupId) -> true/false
  //    - GetRankInGroup(groupId) -> numeric literal
  //    - IsVerified -> true/false
  //    - IsTrue -> true (support internal builder marker)
  // ---------------------------

  // HasRank(groupId, rankId)
  expr = expr.replace(/HasRank\(\s*(\d+)\s*,\s*(\d+)\s*\)/g, (_, gId, rId) => {
    const userRank = groupMap.get(String(gId)) ?? 0
    return userRank === Number.parseInt(rId, 10) ? "true" : "false"
  })

  // InGroup(groupId)
  expr = expr.replace(/InGroup\(\s*(\d+)\s*\)/g, (_, gId) => {
    return groupMap.has(String(gId)) ? "true" : "false"
  })

  // Legacy IsInGroup
  expr = expr.replace(/IsInGroup\(\s*(\d+)\s*\)/g, (_, gId) => {
    return groupMap.has(String(gId)) ? "true" : "false"
  })

  // GetRankInGroup(groupId) -> number literal (0 if missing)
  expr = expr.replace(/GetRankInGroup\(\s*(\d+)\s*\)/g, (_, gId) => {
    const rank = groupMap.get(String(gId))
    return typeof rank === "number" ? String(rank) : "0"
  })

  // IsVerified -> true if we have a robloxId > 0
  expr = expr.replace(/\bIsVerified\b/g, robloxId > 0 ? "true" : "false")

  // Accept internal marker IsTrue / Istrue -> true (legacy builder marker)
  expr = expr.replace(/\bIs[Tt]rue\b/g, "true")

  // Convert Lua operators to JS
  expr = expr.replace(/~=+/g, "!=") // ~= or ~=+ -> !=
  expr = expr.replace(/\band\b/gi, "&&")
  expr = expr.replace(/\bor\b/gi, "||")
  expr = expr.replace(/\bnot\b/gi, "!")

  // Optional: simplify trivial "true && " patterns (so "true && X" -> "X")
  // but be careful not to remove "true" inside strings (we don't allow strings anyway)
  expr = expr.replace(/\btrue\s*&&\s*/g, "")
  expr = expr.replace(/\s*&&\s*true\b/g, "")

  // If expression is empty after replacements -> false
  if (!expr.trim()) return false

  // ---------------------------
  // 3) Safety validation before evaluating
  //    - Remove allowed words 'true' and 'false' and then assert there are no remaining letters
  //    - Also allow digits, whitespace, parentheses and operator chars only
  // ---------------------------
  const temp = expr.replace(/\b(true|false)\b/gi, "")
  if (/[A-Za-z_]/.test(temp)) {
    // Unknown identifier remains — reject to avoid executing unexpected code
    console.error(`[custombinds_subworker] Unsafe token left in expression after replacements: "${origExpr}" -> "${expr}"`)
    return false
  }

  // Ensure only permitted characters exist now (digits, whitespace, operators, parentheses, dots)
  // Allowed chars: 0-9 whitespace () ! & | = < > + - * / % . ,
  if (!/^[0-9\s()!&|=<>+\-*/%.:,]*$/.test(temp)) {
    console.error(`[custombinds_subworker] Expression contains disallowed characters: "${origExpr}" -> "${expr}"`)
    return false
  }

  // ---------------------------
  // 4) Evaluate in a constrained manner
  // ---------------------------
  try {
    // Use Function to evaluate the sanitized expression. Because we removed unknown letters
    // and validated characters, risk is reduced. Still: keep this short and strict.
    // We coerce result to boolean strictly (only true yields true).
    const value = Function(`"use strict"; return (${expr});`)()
    return value === true || value === 1
  } catch (err) {
    console.error(`Bad expression "${expr}":`, err)
    return false
  }
}

;(async () => {
  try {
    if (!workerData || typeof workerData !== "object") {
      throw new Error("workerData must be an object.")
    }

    const { robloxId, userGroups, binds } = workerData

    if (!Array.isArray(userGroups) || !Array.isArray(binds)) {
      throw new Error("Expect workerData to have { robloxId, userGroups: Array, binds: Array }")
    }

    const results = await Promise.all(
      binds.map(async ({ inputId, Condition }) => {
        try {
          const res = await evaluateLogic(Condition, userGroups, robloxId)
          return { inputId, result: !!res }
        } catch (err) {
          // Per-bind error does not crash whole worker
          console.error("evaluateLogic error for condition:", Condition, err)
          return { inputId, result: false }
        }
      }),
    )

    parentPort.postMessage({ results })
  } catch (error) {
    parentPort.postMessage({ error: error.message })
  }
})()
