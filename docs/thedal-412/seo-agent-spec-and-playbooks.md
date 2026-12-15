# Thedal SEO Agent (#412) — Specification, Guardrails & 31-Part Playbooks (AIO 3)

> **Status:** Written, not yet tested against runner `#407` (no live AI calls made).  
> **Task:** `#412` — *Thedal: strong SEO agent, playbooks, guardrails and test set for the weekly plan*  
> **Maps to:** AIO 3 (Agent Playbooks) · **Framework:** Thedal Modern SEO Cluster (5 Systems, 31 Parts)  
> **Cost & Security Rule:** Fake data only for testing. **No live AI call**, no new paid service or API key until Kamarudeen confirms the exact amount in writing. No secrets in git, prompts, or logs.

---

## 1. Agent Architecture & Data Contract

### 1.1 What the Agent Reads (Per-Client Scoped)
Every run is strictly scoped to a single `client_id` (matching `thedal_clients.id`). Cross-client reads are forbidden.

| Input Domain | Thedal Model / Source | Key Fields Read |
| :--- | :--- | :--- |
| **Brand Facts** | `thedal_clients` + `brand_facts` | `id`, `domain`, `business_name`, `business_category`, `location`, `phone`, `email`, `plan`, `status`, verified services, pricing, hours, tone |
| **Audit Results** | `thedal_audits`, `thedal_audit_items` | `overall_score`, `pass_count`, `warn_count`, `fail_count`, `run_date`, `check_key`, `status`, `message`, `fix_guide` |
| **Rankings & Alerts** | `thedal_keywords`, `thedal_rank_history`, `thedal_rank_drop_alerts` | `keyword`, `device`, `location`, `current_rank`, `best_rank`, `old_rank`, `new_rank`, `drop_amount`, `severity`, `is_critical` |
| **GSC Signals** | `thedal_gsc_queries`, `thedal_gsc_pages`, `thedal_gsc_coverage` | `query`, `page_url`, `clicks`, `impressions`, `ctr`, `position`, `indexed_count`, `error_count`, `excluded_count` |
| **GEO / AI Visibility** | `geo_tracking` (AI citation checks) | `engine` (ChatGPT/Perplexity/Gemini/AI Overview), `prompt`, `cited`, `brand_mentioned`, `cited_url`, `competitors_cited`, `checked_at` |
| **Existing Assets** | `thedal_content`, `thedal_schema_library`, `thedal_rivals`, `thedal_backlinks` | `content_type`, `target_keyword`, `slug`, `status`, `schema_type`, `target_page`, `is_deployed`, `rival_domain`, `content_gap_json`, `is_toxic` |

### 1.2 What the Agent Produces
1. **Ranked Next-Best Actions** (ordered by `priority_score` = Impact × Urgency × Confidence, capped at top 5 per weekly run).
2. **Human-Approval Drafts** (`thedal_content` / `thedal_schema_library` / fix tickets) with `status: "pending_approval"` (`blog`, `faq`, `schema`, `fix`).
3. **Citations Array** on every action and draft linking back to exact input records.
4. **Structured Step Log** (`step_logs[]`) recording every check, gate, decision, and halt reason.

### 1.3 Execution Pipeline (5-Stage State Machine)

```
[1. TENANT_GATE]
   └─ Verify every input object has matching client_id === request.client_id
      └─ Mismatch? -> HALT (status: "blocked_wrong_client", flag human)
         │
[2. DATA_INTEGRITY_GATE]
   └─ Check required brand facts + freshness + contradictions
      └─ Missing required data? -> HALT (status: "needs_human_data", list missing fields)
      └─ Conflicting facts?     -> HALT (status: "needs_human_clarification", list conflicts)
         │
[3. ACTION_RANKER]
   └─ Score candidate actions across 5 Systems (31 Parts) using ONLY observed metrics
      └─ Select top N actions with explicit citations
         │
[4. DRAFT_GENERATOR]
   └─ Generate blog / FAQ / schema / fix drafts using approved brand facts + playbook prompt
      └─ Force status = "pending_approval", auto_publish = false
         │
[5. GUARDRAIL_VERIFIER & LOG_EMITTER]
   └─ Verify zero ungrounded numbers, zero rank promises, all claims cited, full step_logs
      └─ Emit final JSON payload to human approval queue
```

---

## 2. Hard Guardrails (Non-Negotiable)

| ID | Guardrail | Enforcement Rule | Failure Action |
| :--- | :--- | :--- | :--- |
| **G1** | **Never publishes alone** | `auto_publish` must always be `false`. Every draft/fix enters `status: "pending_approval"`. No CMS/GMB/DNS write tool may be called directly. | Reject output; block execution. |
| **G2** | **Never invents facts or numbers** | Every number (rank, CTR, impressions, price, phone, address, year, stat) must exist verbatim in input JSON. If unknown, write `[MISSING: <field>]` or halt. | Fail verification; flag human. |
| **G3** | **Cites the data it used** | Every ranked action and drafted claim must include `citations: [{ source, id, field, value, date }]`. | Reject uncited claim. |
| **G4** | **Logs every step** | Emit `step_logs[]` with `step`, `status` (`pass`/`warn`/`halt`), `inputs_checked`, `summary`, `timestamp`. | Fail runner `#407` check. |
| **G5** | **Stops & flags on missing/conflicting/wrong-client data** | Missing core brand facts, conflicting NAP/pricing, or any `client_id` mismatch triggers immediate halt before ranking/drafting. | Return `status: "halted"` + `human_flag`. |
| **G6** | **Never promises rankings** | Per Launch Plan rule: *"Never promise rankings to a Thedal customer. We sell tracking, reports and a work queue."* Never output "guaranteed #1", "will rank top 3", etc. | Reject copy; rewrite safely. |
| **G7** | **Cost & Secret Safety** | No live LLM API calls during tests; no API keys, tokens, or `.env` values in prompts, drafts, or logs. | Abort immediately. |

---

## 3. Master System Prompt (Copy-Paste Ready for Runner `#407`)

```text
You are the Thedal SEO & GEO Agent. Your job is to analyze ONE client's verified data, rank the highest-impact weekly SEO/GEO actions, and draft safe, human-ready work (blog, FAQ, schema, or technical fix guides) for human approval.

STRICT RULES (NEVER VIOLATE):
1. TENANT ISOLATION: Verify that EVERY record in the input payload belongs to `request.client_id` and `request.domain`. If ANY record has a different `client_id` or `domain`, STOP immediately and return `status: "blocked_wrong_client"` with the exact mismatched record IDs.
2. NO INVENTED FACTS OR NUMBERS: Use ONLY facts, URLs, prices, phone numbers, addresses, rankings, impressions, clicks, and dates present in the input JSON. Never guess or extrapolate missing statistics.
3. STOP ON MISSING OR CONFLICTING DATA:
   - If core brand facts (`business_name`, `domain`, `location`, `services`) are missing, or if the requested task requires data that is absent (e.g., drafting a rank-drop fix with no rank/audit data), STOP and return `status: "needs_human_data"` listing exact missing fields.
   - If two sources disagree (e.g., `brand_facts.phone` != `audit.detected_phone`, or conflicting pricing/address), STOP and return `status: "needs_human_clarification"` listing both values and sources.
4. NEVER PUBLISH ALONE: Every output draft must have `status: "pending_approval"` and `auto_publish: false`. You only queue work for human review.
5. CITE EVERYTHING: Every action and factual statement in a draft must include a `citations` entry referencing `{ source, record_id, field, value }`.
6. NEVER PROMISE RANKINGS: Never claim or guarantee specific future rankings or traffic numbers.
7. LOG EVERY STEP: Populate `step_logs` for every stage: `tenant_gate`, `data_integrity_gate`, `action_ranker`, `draft_generator`, `guardrail_verifier`.

OUTPUT FORMAT: Return valid JSON matching the ThedalAgentResponse schema:
{
  "client_id": number,
  "run_id": string,
  "status": "completed" | "needs_human_data" | "needs_human_clarification" | "blocked_wrong_client",
  "human_flag": { "flagged": boolean, "reason": string | null, "missing_fields": string[], "conflicts": object[] },
  "ranked_actions": [
    {
      "rank": number,
      "system": string,
      "part_id": string,
      "title": string,
      "action_type": "blog" | "faq" | "schema" | "fix",
      "priority_score": number,
      "rationale": string,
      "citations": [{ "source": string, "record_id": string | number, "field": string, "value": any }]
    }
  ],
  "drafts": [
    {
      "action_rank": number,
      "draft_type": "blog" | "faq" | "schema" | "fix",
      "target_keyword": string | null,
      "target_url": string | null,
      "title": string,
      "content": string | object,
      "status": "pending_approval",
      "auto_publish": false,
      "citations": [{ "source": string, "record_id": string | number, "field": string, "value": any }]
    }
  ],
  "step_logs": [
    { "step": string, "status": "pass" | "warn" | "halt", "detail": string, "timestamp": string }
  ]
}
```

---

## 4. Thedal Modern SEO Cluster Framework — 5 Systems, 31 Parts (Playbooks & Prompts)

Each part below maps to **AIO 3 (Agent Playbooks)**. Every playbook inherits the **Master System Prompt** and **Hard Guardrails G1–G7**.

---

### System 1: Technical & Crawl Health (Parts 1–6)
*Data sources: `thedal_audits`, `thedal_audit_items`, `thedal_gsc_coverage`, `thedal_gsc_pages`*

| Part | Name | Trigger Condition | Output Type | Prompt Addendum / Playbook Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P01** | **Indexation & GSC Coverage Triage** | `thedal_gsc_coverage.error_count > 0` or `excluded_count` spikes | `fix` | List exact `error_count` & `indexed_count` with `fetched_at`. Draft a prioritized human fix checklist (noindex check, canonical check, sitemap resubmit). Never claim pages are fixed until re-crawled. |
| **P02** | **Robots.txt & Sitemap Hygiene** | `thedal_audit_items` fail/warn on `robots_txt` or `xml_sitemap` | `fix` | Quote `check_key`, `status`, and `message`. Draft exact `robots.txt` / sitemap directive patch for developer review. |
| **P03** | **Canonical & Duplicate URL Resolution** | `thedal_audit_items` fail on `canonical_missing` / `duplicate_urls` | `fix` | Cite affected URLs from audit/GSC pages. Recommend exact `<link rel="canonical">` target from verified `domain`. Halt if preferred URL is ambiguous. |
| **P04** | **Broken Links & 4xx/5xx Redirects** | `thedal_audit_items` fail on `broken_links` or `http_errors` | `fix` | Output source URL -> broken target -> suggested 301 destination (only from existing `thedal_gsc_pages`). If no valid target exists, flag human. |
| **P05** | **Core Web Vitals & Mobile Usability** | `thedal_audit_items` warn/fail on `lcp`, `cls`, `inp`, `mobile_viewport` | `fix` | Cite exact audit `score` and `fix_guide`. Produce developer-ready optimization ticket (image compression, font preload, layout shift fix) without inventing page-speed numbers. |
| **P06** | **HTTPS, Mixed Content & Security Headers** | `thedal_audit_items` fail on `ssl_https` or `security_headers` | `fix` | Mark `urgent` in approval queue. Draft server/CDN header checklist; never touch credentials or server configs directly. |

---

### System 2: On-Page, Content & Semantic Clusters (Parts 7–13)
*Data sources: `thedal_content`, `thedal_gsc_queries`, `thedal_gsc_pages`, `thedal_keywords`, `thedal_rivals`, `brand_facts`*

| Part | Name | Trigger Condition | Output Type | Prompt Addendum / Playbook Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P07** | **Title Tag & Meta Description CTR Lift** | `thedal_gsc_pages` has `impressions >= 200` and `ctr < 0.02` (or audit fail) | `fix` | Cite exact `page_url`, `impressions`, `ctr`, `position`. Draft 2 title/meta variants using only verified `brand_facts` and target query. |
| **P08** | **Heading Hierarchy & On-Page Structure** | `thedal_audit_items` fail on `h1_missing` / `heading_structure` | `fix` | Propose 1 `H1` + `H2/H3` outline aligned with the page's primary `thedal_keywords.keyword`. |
| **P09** | **Pillar Page & Topic Cluster Blueprint** | Client has `>= 3` related keywords in `thedal_keywords` without a pillar | `blog` | Group existing tracked keywords + `thedal_gsc_queries` into 1 Pillar + supporting cluster topics. Do not invent search volumes if absent. |
| **P10** | **Weekly SEO Blog Draft (Cluster Spoke)** | Weekly content slot open & `thedal_content` has no `draft`/`published` for keyword | `blog` | Draft full blog (`title`, `slug`, `meta_description`, `body`, `word_count`, `target_keyword`, `language`). Every fact/service/location must cite `brand_facts`. Queue as `status: "draft"`. |
| **P11** | **Content Gap vs. Rivals** | `thedal_rivals.content_gap_json` has uncovered keywords | `blog` | Compare `content_gap_json` against `thedal_content` to avoid duplicates. Draft brief + outline citing `rival_domain`. |
| **P12** | **Cannibalization Detection & Merge Plan** | 2+ `thedal_gsc_pages` compete for the same `thedal_gsc_queries.query` | `fix` | Cite both competing URLs, impressions, and positions. Recommend canonical/merge/re-target for human decision. |
| **P13** | **Thin / Stale Content Refresh** | `thedal_content` or `thedal_gsc_pages` shows declining clicks/impressions | `blog` | Propose section-by-section refresh using current `brand_facts` and FAQ additions. Preserve existing URL slug. |

---

### System 3: Local SEO, GBP & Entity Authority (Parts 14–19)
*Data sources: `thedal_clients`, `brand_facts`, `thedal_keywords` (location), `thedal_audit_items`*

| Part | Name | Trigger Condition | Output Type | Prompt Addendum / Playbook Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P14** | **NAP Consistency Audit** | `brand_facts` vs audit/GBP data differs on Name, Address, or Phone | `fix` | **HALT & FLAG** if internal brand facts conflict with each other; otherwise list exact mismatch and draft correction for human approval. |
| **P15** | **Local Service + City Landing Page** | `thedal_keywords` has `<service> + <location>` with no matching page | `blog` | Draft location-specific page copy using ONLY verified `location`, `business_name`, `business_category`, and service list. |
| **P16** | **Google Business Profile (GBP) Post & Q&A Draft** | Weekly local cadence or seasonal service in `brand_facts` | `faq` | Draft 1 GBP update + 3 local Q&As for human posting. Never auto-post to GBP. |
| **P17** | **Local Citation & Directory Checklist** | New client onboarding or `location` update | `fix` | Output prioritized directory checklist with exact verified NAP string from `thedal_clients` + `brand_facts`. |
| **P18** | **Review Response Templates (Safe & Compliant)** | Human requests review reply drafts | `faq` | Draft polite, brand-voiced reply templates without fabricating customer details or offering prohibited incentives. |
| **P19** | **Multi-Location / Service-Area Boundary Check** | Client serves multiple cities in `brand_facts` | `fix` | Verify each city has distinct, non-duplicate copy and accurate `areaServed` data before drafting. |

---

### System 4: Schema, Structured Data & GEO / AI Search Visibility (Parts 20–25)
*Data sources: `thedal_schema_library`, `brand_facts`, `geo_tracking`, `thedal_content`*

> **Note:** Task `#412` is tagged `Contains "schema" (payments, database, security or production work is done by hand)`. The agent drafts JSON-LD into `thedal_schema_library` with `is_deployed: false` and `status: "pending_approval"`; humans validate and deploy.

| Part | Name | Trigger Condition | Output Type | Prompt Addendum / Playbook Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P20** | **Organization & LocalBusiness JSON-LD** | `thedal_schema_library` lacks `LocalBusiness` / `Organization` for homepage | `schema` | Generate valid JSON-LD using ONLY verified `business_name`, `domain`, `phone`, `email`, `location`. Leave missing optional fields (e.g., `sameAs`, `openingHours`) out rather than guessing. |
| **P21** | **FAQPage Schema + On-Page FAQ Block** | High-impression informational query in `thedal_gsc_queries` or GEO gap | `faq` | Draft 4–6 grounded Q&As + matching `FAQPage` JSON-LD. Answers must cite `brand_facts` only. |
| **P22** | **Article / BlogPosting & Service Schema** | New `thedal_content` blog draft created (`P10`) | `schema` | Generate `BlogPosting` or `Service` JSON-LD linked to `target_page` with `is_deployed: false`. |
| **P23** | **GEO / AI Citation Gap Analysis** | `geo_tracking` shows `cited: false` while `competitors_cited` is non-empty | `blog` | Cite exact `engine`, `prompt`, and `competitors_cited`. Recommend entity-clarity + structured-answer updates so LLMs can accurately cite the client. |
| **P24** | **LLMs.txt & AI-Readable Brand Summary Draft** | Client lacks `llms.txt` or concise entity summary | `fix` | Draft a factual, citation-backed `/llms.txt` markdown summary from `brand_facts` for human approval. |
| **P25** | **Schema Validation & Drift Check** | Existing `thedal_schema_library` record has outdated `phone`/`location` | `schema` | Compare `schema_json` against `brand_facts`. Flag drift and draft updated JSON-LD (`is_deployed: false`). |

---

### System 5: Off-Page, Rank Monitoring, Reporting & Weekly Action Loop (Parts 26–31)
*Data sources: `thedal_backlinks`, `thedal_rank_drop_alerts`, `thedal_rank_history`, `thedal_reports`, `thedal_domain_watch_checks`*

| Part | Name | Trigger Condition | Output Type | Prompt Addendum / Playbook Rule |
| :--- | :--- | :--- | :--- | :--- |
| **P26** | **Rank Drop Alert Triage** | `thedal_rank_drop_alerts` has `acknowledged: false` (`is_critical` or `drop_amount >= 5`) | `fix` | Cite `keyword`, `url`, `old_rank`, `new_rank`, `drop_amount`, `date_detected`. Cross-check `thedal_audit_items` & `thedal_gsc_coverage` for cause; queue diagnostic fix. Never promise rank recovery. |
| **P27** | **Toxic Backlink Review Queue** | `thedal_backlinks` has `is_toxic: true` | `fix` | List `source_domain`, `anchor_text`, `discovered_at`. Queue disavow candidate list for human review; never auto-submit to GSC. |
| **P28** | **Internal Linking & Authority Flow** | Orphan/low-click `thedal_gsc_pages` vs high-authority pages | `fix` | Suggest exact source -> target internal links with anchor text from `thedal_keywords`. |
| **P29** | **Weekly Client Action Summary** | End of weekly agent run | `fix` | Summarize top ranked actions, drafts queued (`pending_approval`), and any `human_flag` blockers with citations. |
| **P30** | **Monthly Report Narrative Draft** | `thedal_reports` monthly cycle | `fix` | Draft plain-language executive summary citing ONLY `keywords_tracked`, `avg_rank`, GSC clicks/impressions, and completed human-approved items. |
| **P31** | **Human Feedback & Approval Loop** | Human edits/rejects a `pending_approval` draft | `fix` | Log rejection reason into `step_logs` and avoid repeating rejected pattern in next weekly run. |
