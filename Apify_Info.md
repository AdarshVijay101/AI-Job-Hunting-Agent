# Actor ID: s3dtSTZSZWFtAVLn5

# Apify Client Endpoint Example:
from apify_client import ApifyClient

### Initialize the ApifyClient with your API token
client = ApifyClient("<YOUR_API_TOKEN>")

### Prepare the Actor input
run_input = {
    "timeRange": "7d",
    "limit": 10,
    "includeAi": True,
    "includeLinkedIn": None,
    "titleSearch": None,
    "titleExclusionSearch": None,
    "locationSearch": None,
    "locationExclusionSearch": None,
    "descriptionSearch": None,
    "descriptionExclusionSearch": None,
    "organizationSearch": None,
    "organizationExclusionSearch": None,
    "domainFilter": None,
    "domainExclusionFilter": None,
    "descriptionType": "text",
    "ats": None,
    "atsExclusionFilter": None,
    "aiEmploymentTypeFilter": None,
    "aiWorkArrangementFilter": None,
    "aiHasSalary": None,
    "aiExperienceLevelFilter": None,
    "aiVisaSponsorshipFilter": None,
    "aiTaxonomiesFilter": None,
    "aiTaxonomiesPrimaryFilter": None,
    "aiTaxonomiesExclusionFilter": None,
    "populateAiRemoteLocation": False,
    "populateAiRemoteLocationDerived": False,
    "removeAgency": None,
    "liIndustryFilter": None,
    "liOrganizationEmployeesLte": None,
    "liOrganizationEmployeesGte": None,
    "remote only (legacy)": None,
    "datePostedAfter": None,
}

### Run the Actor and wait for it to finish
run = client.actor("s3dtSTZSZWFtAVLn5").call(run_input=run_input)

### Fetch and print Actor results from the run's dataset (if there are any)
for item in client.dataset(run["defaultDatasetId"]).iterate_items():
    print(item)

# Input.json the one that I have been using to manually run the Apify actor
{
    "aiHasSalary": false,
    "aiVisaSponsorshipFilter": false,
    "ats": [
        "workday"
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
    ],
    "includeAi": false,
    "includeLinkedIn": false,
    "limit": 200,
    "locationSearch": [
        "United States"
    ],
    "organizationExclusionSearch": [
        "Truveta",
        "Applied Intuition",
        "Captivation Software",
        "SpaceX",
        "Coreweave"
    ],
    "populateAiRemoteLocation": false,
    "populateAiRemoteLocationDerived": false,
    "remote only (legacy)": false,
    "removeAgency": false,
    "timeRange": "24h",
    "titleExclusionSearch": [
        "Principal Software Engineer",
        "Staff Software Engineer",
        "Principal",
        "Staff",
        "Director",
        "Vice President",
        "Assistant Vice President",
        "Lead",
        "Director"
    ],
    "titleSearch": [
        "Software Engineer",
        "Software Development Engineer",
        "Full-Stack Engineer"
    ]
}