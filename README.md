# Confluence Automatic Report

This project automates the process of downloading a PDF from a Confluence page and sending it to a Slack channel using a template message. You can customize the template message by modifying the `template_sod.md` and `template_eod.md` files.

## Overview

The script utilizes the Confluence REST API to generate a PDF from a specified Confluence page and sends it to a Slack channel using the Slack API. The generated document is saved locally as a PDF file.

## Requirements

Before using this project, ensure the following prerequisites are met:

### Slack API Setup

1. Visit [Slack API](https://api.slack.com/apps/) and create a new app.
2. Under `OAuth & Permissions`, add the following `User Token Scopes`:
   - `admin`
   - `channels:history`
   - `channels:read`
   - `chat:write`
   - `files:write`
   
   *Note: Some permissions may not be required, but these are suggested for initial setup.*

3. Install the app and obtain your API token from the main app page.

### Confluence API Setup

1. Follow the [Atlassian documentation](https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/) to generate a Confluence API token.

### Environment Variables

Set the following environment variables in a `.env` file:

```
CONFLUENCE_DOMAIN=cielo24.atlassian.net
CONFLUENCE_USERNAME=bruno.meyer@brickabode.com
CONFLUENCE_API_TOKEN=your_confluence_api_token
CONFLUENCE_PAGE_ID=your_confluence_page_id
SLACK_TOKEN=your_slack_api_token
SLACK_CHANNEL=your_slack_channel_id_or_name
```

Replace placeholders with your actual credentials and IDs.

## Running the Script

You can run the script using the following commands:

```bash
node index.js sod  # Start of Day report
node index.js eod  # End of Day report
```

## Suggestions for Automation

This project does not include built-in automation for periodic execution. However, you can use `cron jobs` to automate the script execution at regular intervals.

### Example: Automate with Cron Jobs

1. Create a cron job script:

```bash
#!/bin/bash
# /home/user/cron-entry-sod.sh

cd /home/user/
node index.js sod
```

2. Edit your crontab configuration:

```bash
sudo crontab -e
```

3. Add the following line to schedule the script execution every day at 10:30 AM:

```
30 10 * * * /home/user/cron-entry-sod.sh
```

Repeat the above steps for the EOD report with a different script file if needed.

---

By following these steps, you can automate the generation and delivery of reports from Confluence to Slack, making it a streamlined and efficient process.
