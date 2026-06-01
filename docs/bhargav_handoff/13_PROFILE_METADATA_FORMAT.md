# Profile Metadata Format

To ensure the LLM correctly interprets a candidate's context (such as relocation willingness), the backend expects a structured metadata header at the very top of `resume_text` in the `resume_versions` table.

Because the LLM only sees the raw text provided, it cannot assume a candidate will relocate for an onsite role unless explicitly told. 

### Recommended Format
Before the main body of the resume begins, prepend this exact structure:

```text
PROFILE METADATA
Candidate Name: [Name]
Current Location: [City, State]
Work Authorization: [Status e.g. US Citizen, H1B, etc.]
Open to Relocation: [Yes / No / Limited]
Relocation Preference: [Anywhere in the United States / Only IL, TX, CA, NY / Not open]
Target Role Family: [Software Engineer / AI Engineer / Data Engineer / Data Analyst]
Target Seniority: [Entry / Junior / Mid / Senior]
Preferred Work Mode: [Remote / Hybrid / Onsite / Any]
Domain Preferences: [Healthcare, Finance, E-commerce, etc.]

[... Rest of standard resume text begins here ...]
```

### Why This Is Required
- **Location Conflict Resolution**: The ATS Engine prompt has specific rules designed to read the "Open to Relocation" and "Relocation Preference" fields. If a job is onsite in another state, and the candidate is "Open to Relocation: Yes", it will safely bypass the hard gate. If no relocation is mentioned, the system treats it as uncertain.
- **Target Role Tuning**: By explicitly defining the target role family and seniority, the LLM better understands which parts of the candidate's experience to highlight.

**Note for Dashboard Implementation**: Bhargav will handle the resume manager from the dashboard. Ensure that when a new resume is saved or updated in the database, this metadata block is injected cleanly at the top of the `resume_text` column.
