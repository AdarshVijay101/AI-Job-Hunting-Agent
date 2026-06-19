create table if not exists public.pipeline_config (
    key        text primary key,
    value      jsonb not null,
    updated_at timestamptz not null default now()
);

-- Seed initial values from existing YAML files (run once; ON CONFLICT skips if already present)
insert into public.pipeline_config (key, value) values

('apify', '{
  "actor_id": "s3dtSTZSZWFtAVLn5",
  "base": {
    "timeRange": "24h",
    "limit": 200,
    "includeAi": false,
    "includeLinkedIn": false,
    "descriptionType": "text",
    "populateAiRemoteLocation": false,
    "populateAiRemoteLocationDerived": false,
    "removeAgency": false,
    "aiHasSalary": false,
    "aiVisaSponsorshipFilter": false,
    "remote only (legacy)": false,
    "titleSearch": [
      "Software Engineer",
      "Software Development Engineer",
      "Full-Stack Engineer",
      "Data Analyst"
    ],
    "titleExclusionSearch": [
      "Principal Software Engineer",
      "Staff Software Engineer",
      "Principal",
      "Staff",
      "Director",
      "Vice President",
      "Assistant Vice President",
      "Lead"
    ],
    "locationSearch": [
      "United States"
    ],
    "organizationExclusionSearch": [
      "Truveta",
      "Applied Intuition",
      "Captivation Software",
      "SpaceX",
      "Coreweave",
      "Speechify",
      "Expedia"
    ],
    "descriptionExclusionSearch": [
      "Clearance is required",
      "does not support immigration",
      "no sponsorship",
      "cannot sponsor",
      "not able to sponsor",
      "sponsorship is not available",
      "no H1B",
      "Clearance",
      "Sponsorship is not available",
      "Candidates must be eligible to work in the United States without requiring company sponsorship to obtain or keep U.S. work authorization"
    ]
  },
  "runs": [
    { "label": "Workday",    "ats": ["workday"] },
    { "label": "Greenhouse", "ats": ["greenhouse"] },
    { "label": "Ashby",      "ats": ["ashby"] },
    { "label": "All others", "atsExclusionFilter": ["workday", "greenhouse", "ashby"] }
  ]
}'::jsonb),

('pipeline', '{
  "llm": {
    "provider": "openai_compatible",
    "model": "google/gemma-4-26b-a4b-it",
    "fit_threshold": 70,
    "max_jobs_per_run": 100,
    "max_concurrent_evaluations": 20,
    "stop_on_quota_error": true
  },
  "exports": {
    "enabled": true,
    "format": "csv",
    "output_dir": "outputs/jha_exports"
  }
}'::jsonb),

('profile', '{
  "eligibility": {
    "work_authorized": true,
    "sponsorship_needed": true,
    "itar_eligible": false,
    "clearance_current": false,
    "clearance_eligible": false
  }
}'::jsonb)

on conflict (key) do nothing;
