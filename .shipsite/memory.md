# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-10 · 模型路由偏好：规划和审查用 GLM-5.4，写代码和测试用 GLM-5.3-Flash（11月24日至12月24日该套餐额度消耗减半），优先走 zai-coding 连接以节省额度 — owner's words: "用 GLM-5.4 做规划和审查，用 GLM-5.3-Flash 写代码、补测试 帮我用节省高效的方式来" — examples, not rules: GLM-5.4; GLM-5.3-Flash; zai-coding (from dijiang:turn_eb90124f086a4caca66b)

## Never do
_(none yet)_

## Product decisions
- 2026-12-13 · 付费方向已定（orq_r1bp28d8xd）：调音器、音阶标尺、钢琴键参考等工具保持免费引流；「练习历史云端记录 + 进阶练习 + 多设备同步」做成付费进阶版，约 $6/月，与竞品会员价对齐。付费入口要等：自有域名 → Google 登录 → 收款平台接好后再打开。 — why: 主人明确同意按竞品调研结论设置付费，后续开通收费时按此结构执行。 (from dijiang:turn_cc9fa11926cb4f25bc20)

## Open issues
- 2026-12-25 · 首页草稿本轮修了三处状态门控：#tuneRow（idle 显示未就绪 Tune + Load example）、#micError 仅 error 态显示、#tuneReady「Tune it」仅 example 态显示替换未就绪按钮；修后 self_check 四态 clear。首屏截图仍被 owner_browser_unavailable:daily_allowance_spent 挡住。 — why: 渲染配额连续多轮耗尽，后续轮次先空 edits 重发 render_draft 确认截图，再以本记忆核对状态门控未回退。 (from run_354414b1-5ca-design)
- 2026-12-25 · 首页草稿已完成并通过 self_check 四态（idle/example/listening/error，select hover 已补），但 render_draft 连续被 owner_browser_unavailable:daily_allowance_spent 挡住；草稿已存于 /（含 1 个 select 样式 edit）。后续轮次直接用空 edits 重发 render_draft 即可，不要重写 html（fresh — why: 2026-12-25 设计 run：check_design 契约全绿（components 检查靠 prose 中的控件规格章节转绿），仅剩首屏截图这一步被浏览器日配额挡住；上一轮（run_8e0eda58）同一阻塞以空 edits 重发后仍未成功。 (from run_354414b1-5ca-design)
- 2026-12-25 · QA keeps finding: route-1:jtbd-e2e-failed:tool-spec,tool-spec:vocal-pitch-tuner:sample:idle-to-listening:acceptance_failed:vocal-pitch-tuner:idle-to-listening: "[data-tool]" data-state="error" (expected "listening") — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 4×] (from run_db403a99-2ee-infra-qa)
- 2026-12-25 · QA keeps finding: real-use-run:vocal-pitch-tuner: the tool showed its error state 0.1 s after the start with its inputs ("No microphone could be opened. Check that one is connected and not in use by another app, then try — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_db403a99-2ee-infra-qa)
- 2026-12-25 · QA keeps finding: real-use-regressed:vocal-pitch-tuner:run: the live version's real-use run of this tool passed and this change fails it. Put that run back. — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_db403a99-2ee-infra-qa)
- 2026-12-25 · 首页唯一渲染持续被 owner_browser_unavailable（每日配额）挡住；首页草稿已含 play_pause 修复（示例音按钮双标签 label-start/label-stop），self_check_draft 四态（idle/listening/example/error）通过。后续直接以空 edits 重发 render_draft，成功即完成；不要重写 html（fresh 会被拒）。 — why: 2026-12-24 设计 run：render_draft 两次报 owner_browser_unavailable:daily_allowance_spent；草稿与 check_design 契约（passes:true）已一致。 (from run_8e0eda58-18e-design)
- 2026-12-10 · Browser render lane (render_draft and owner-browser competitors) can be down for a whole day: owner's Cloudflare browser allowance is spent daily; verify drafts statically with self_check_draft and hand in the checked do — why: 2026-12-10 design run for vocal-tuner: render_draft refused with owner_browser_unavailable after edits were applied; self_check_draft passed on the same draft. (from run_cb88aaef-891-design)

## Lessons
- 2026-12-25 · Never wrap app/layout.tsx children in a type-root/font div: Next hydration then fails with React #418, the client tree unmounts, and every data-capability tool surface vanishes (tool-sample-floor timeouts). layout.tsx mu — why: 2026-12-25 build check: dist had the hooks statically but hydration error #418 removed them from the live DOM; reverting layout.tsx to <><Analytics/>{children}</> made both tool pages pass with 2 surfaces / 1 primary / 5 inputs. (from run_ba48a62d-881)
