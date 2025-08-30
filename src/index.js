/*
  This script is used to download a PDF from a Confluence page and send it to a Slack channel.

  The script uses the Confluence REST API to generate a PDF from a Confluence page and then sends it to a Slack channel using the Slack API.
  The script requires the following environment variables to be set:
  - CONFLUENCE_DOMAIN: The domain of the Confluence instance.
  - CONFLUENCE_USERNAME: The username of the Confluence user.
  - CONFLUENCE_API_TOKEN: The API token of the Confluence user.
  - CONFLUENCE_PAGE_ID: The ID of the Confluence page from which to generate the PDF.
  - SLACK_TOKEN: The Slack API token.
  - SLACK_CHANNEL: The Slack channel ID or name to which to send the PDF.

  The script can be run with the following command:
  ```
  node index.js sod
  node index.js eod
  ```
  
  Different template messages can be used by changing the template_sod.md and template_eod.md files
*/

import { writeFileSync, createReadStream, statSync, readFileSync } from 'fs';
import fetch, { Headers } from "node-fetch";
import { WebClient } from '@slack/web-api';
import dotenv from 'dotenv';
// const { ZulipConnector } = await import('./send_to_zulip.js');
import { ZulipConnector } from './ZulipConnector.js';

// const fs = require('fs');
// const path = require('path');
import fs from 'fs';

dotenv.config();


// Load config.json
const config = JSON.parse(fs.readFileSync('config.json', 'utf8'));

let DEFAULT_REPORT_ID = 0;

const confluenceDomain = process.env.CONFLUENCE_DOMAIN;
const username = process.env.CONFLUENCE_USERNAME;
const apiToken = process.env.CONFLUENCE_API_TOKEN;
const pageId = process.env.CONFLUENCE_PAGE_ID;
const slackToken = process.env.SLACK_TOKEN;
const slackChannel = process.env.SLACK_CHANNEL;


// Verify if this is a weekend day
const today = new Date();
const isWeekend = today.getDay() === 0 || today.getDay() === 6; // 0 = Sunday, 6 = Saturday
if (isWeekend) {
  console.log("Today is a weekend day, exiting script.");
  process.exit(0);
}

console.log("slackChannel: " + slackChannel);
console.log("slackToken: " + slackToken);


const removeMessageFromSlack = async (ts) => {
  const slack = new WebClient(slackToken);
  console.log(`Removing message with ts ${ts} from Slack channel ${slackChannel}`);
  try {
    const result = await slack.chat.delete({
      channel: slackChannel,
      ts: ts,
    });

    if (!result.ok) {
      throw new Error(`Failed to delete message: ${result.error}`);
    }
    console.log(`Message with ts ${ts} deleted from Slack channel ${slackChannel}`);
  } catch (error) {
    console.error(`Failed to delete message with ts ${ts} from Slack channel ${slackChannel}:`, error);
  }
};


const args = process.argv.slice(2);
let report_type = args[0] || 'sod';
// let report_type = 'eod';

// Check if --skip-send
const skipSend = args.includes('--skip-send');

if (!confluenceDomain || !username || !apiToken || !pageId) {
  console.error('Please set the environment variables: CONFLUENCE_DOMAIN, CONFLUENCE_USERNAME, CONFLUENCE_API_TOKEN, CONFLUENCE_PAGE_ID');
  process.exit(1);
}

if (!skipSend && (!slackToken || !slackChannel) && config.output_target.includes('slack')) {
  console.error('Please set the environment variables: SLACK_TOKEN, SLACK_CHANNEL or enable --skip-send');
  process.exit(1);
}


// Try to update DEFAULT_REPORT_ID using the last SOD or EOD numers report number +1 from local files
// Report files are named in the format: 1078-01012023-123456.pdf
const reportFiles = fs.readdirSync('.')
  .filter(file => file.match(/^\d+-\d{6}-\d{6}\.pdf$/))
  .map(file => {
    const parts = file.split('-');
    return {
      id: parseInt(parts[0]),
      date: parts[1],
      time: parts[2].replace('.pdf', '')
    };
  });

  
if (reportFiles.length > 0) {
  // Sort by id in descending order
  reportFiles.sort((a, b) => b.id - a.id);

  // Set DEFAULT_REPORT_ID to the id of the first file
  DEFAULT_REPORT_ID = reportFiles[0].id;
  if (report_type === 'sod') DEFAULT_REPORT_ID += 1;
  console.log(`Setting DEFAULT_REPORT_ID to ${DEFAULT_REPORT_ID} based on existing report files
  `);
} else {
  console.log(`No existing report files found, using DEFAULT_REPORT_ID = ${DEFAULT_REPORT_ID
  }`);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const waitForTaskCompletion = async (taskId, headers) => {
  while (true) {
    await sleep(2000);
    const progress = await fetch(`${apiDomain}/wiki/services/api/v1/task/${taskId}/progress`, { headers })
      .then(res => res.json());

    console.log(`Downloading PDF... (${progress.progress}%)`);
    switch (progress.state) {
      case 'PDF_GENERATED':
      case 'IN_PROGRESS':
        break;
      case 'UPLOADED_TO_S3':
        return progress.result;
      default:
        throw new Error('Unknown state');
    }
  }
};

function getFilesizeInBytes(filename) {
  var stats = statSync(filename);
  var fileSizeInBytes = stats.size;
  return fileSizeInBytes;
}

const sendToSlack = async (filePath, channel, message, pdfTitle) => {
  const slack = new WebClient(slackToken);

  const result = await slack.filesUploadV2({
    channel_id: slackChannel,
    initial_comment: message,
    file: filePath,
    filename: pdfTitle,
  });
};

const getNextReportId = async (report_type) => {

  // Store conversation history
  let conversationHistory;
  let reportNumber = null;
  
  try {
    const slack = new WebClient(slackToken);
    // Call the conversations.history method using WebClient
    const result = await slack.conversations.history({
      channel: slackChannel
    });
  
    conversationHistory = result.messages;
  
    // Print results
    console.log(conversationHistory.length + " messages found in " + slackChannel);
  
    // for each message in the reverse order
    for (let i = 0; i < conversationHistory.length; i++) {
      const message = conversationHistory[i];

      let includeText;
      if (report_type === 'sod') {
        includeText = 'Our Daily Plan';
      }
      else if (report_type === 'eod') {
        includeText = 'Our Daily Report';
      }
      if (message.text.includes(includeText)) {
        // Extract the number of report. Example of text message: Our Daily Plan #1 is avaliable..
        reportNumber = message.text.match(/#(\d+)/)[1];
        console.log('Report number found: ' + reportNumber);
        break;
      }
    }
  }
  catch (error) {
    console.error(error);
  }
  return parseInt(reportNumber) + 1;
}

const date = new Date();
const month = String(date.getMonth() + 1).padStart(2, '0');
const day = String(date.getDate()).padStart(2, '0');
const hours = String(date.getHours()).padStart(2, '0');
const minutes = String(date.getMinutes()).padStart(2, '0');
const seconds = String(date.getSeconds()).padStart(2, '0');
const year = date.getFullYear();

let nextReportId = null;
let pdfName = `${day}-${month}-${year}-${hours}${minutes}${seconds}.pdf`;
if (config.report_number_from !== null) {
  if(config.report_number_from == "slack"){
    nextReportId = await getNextReportId(report_type);
  }
  if(config.report_number_from == "date"){
    nextReportId = `${year}-${month}-${day}`;
    pdfName = `${report_type}-${year}-${month}-${day}.pdf`;
  }
}

const pdfPath = `./${pdfName}`;

const apiDomain = `https://${confluenceDomain}`;

if(true){
  const headers = new Headers();
  headers.append('Authorization', `Basic ${Buffer.from(username + ':' + apiToken).toString('base64')}`);
  headers.append('X-Atlassian-Token', 'no-check');

  const pdfDownloadPage = await fetch(`${apiDomain}/wiki/spaces/flyingpdf/pdfpageexport.action?pageId=${pageId}`, { headers })
    .then(res => res.text());

  const taskId = pdfDownloadPage
    .split('\n')
    .find(line => line.includes('ajs-taskId'))
    .match(/[a-f0-9]{8}-[a-f0-9-]+/)[0];

  const taskResult = await waitForTaskCompletion(taskId, headers);

  const downloadUrl = await fetch(`${apiDomain}${taskResult}`, { headers })
    .then(res => res.text());

  const pdfBuffer = await fetch(downloadUrl)
    .then(res => res.arrayBuffer());
  writeFileSync(pdfPath, Buffer.from(pdfBuffer));

  console.log(`PDF downloaded to ${pdfPath}, size: ${getFilesizeInBytes(pdfPath)} bytes`);
}


if(!skipSend){
  var report_number = "";
  if(typeof nextReportId === 'number') {
    report_number = "#"+nextReportId.toString();
  }
  else{
    report_number = nextReportId;
  }
  // load template_message from template.md file
  let template_message = readFileSync(`template_${report_type}.md`, 'utf8');
  template_message = template_message.replace('{{report_number}}', report_number);

  for (let i = 0; i < config.output_target.length; i++) {
    const target = config.output_target[i];
    if (target === 'zulip') {
      // Send to Zulip
      const zulipApiKey = process.env.ZULIP_API_KEY;
      const zulipApiUrl = process.env.ZULIP_API_URL;
      const zulipApiEmail = process.env.ZULIP_API_EMAIL;
      const zulipStream = process.env.ZULIP_STREAM || 'Autocore';
      const zulipTopic = process.env.ZULIP_TOPIC || 'daily-status';

      if (!zulipApiKey || !zulipApiUrl) {
        console.error('Please set the environment variables: ZULIP_API_KEY, ZULIP_API_URL');
        process.exit(1);
      }

      console.log("Sending to Zulip stream " + zulipStream + " topic " + zulipTopic);
      console.log("Message: " + template_message);
      console.log("Attachments: " + pdfPath);

      const zulip = new ZulipConnector(zulipApiKey, zulipApiUrl, zulipApiEmail);
      await zulip.sendMessage(zulipStream, zulipTopic, template_message, [pdfPath]);
    }
    else if (target === 'google_drive') {
      // Send to Google Drive
      console.log("Sending to Google Drive is not implemented yet");
    }
    else if (target === 'slack') {
      await sendToSlack(pdfPath, slackChannel, template_message, pdfTitle);
    }
  }
}
else{
  console.log("Skipping sending to Slack as --skip-send is set");
}
