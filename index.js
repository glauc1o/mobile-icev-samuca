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
dotenv.config();

const confluenceDomain = process.env.CONFLUENCE_DOMAIN;
const username = process.env.CONFLUENCE_USERNAME;
const apiToken = process.env.CONFLUENCE_API_TOKEN;
const pageId = process.env.CONFLUENCE_PAGE_ID;
const slackToken = process.env.SLACK_TOKEN;
const slackChannel = process.env.SLACK_CHANNEL;

const args = process.argv.slice(2);
let report_type = args[0] || 'sod';
// let report_type = 'eod';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const waitForTaskCompletion = async (taskId, headers) => {
  while (true) {
    await sleep(2000);
    const progress = await fetch(`${apiDomain}/wiki/services/api/v1/task/${taskId}/progress`, { headers })
      .then(res => res.json());

    console.log(progress);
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
  console.log(result);  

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


const nextReportId = await getNextReportId(report_type);
console.log(nextReportId);

// set pdfTitle to the current date in the format nextReportId_DDMMYYYY-HHMMSS
const date = new Date();
const month = String(date.getMonth() + 1).padStart(2, '0');
const day = String(date.getDate()).padStart(2, '0');
const hours = String(date.getHours()).padStart(2, '0');
const minutes = String(date.getMinutes()).padStart(2, '0');
const seconds = String(date.getSeconds()).padStart(2, '0');
const year = date.getFullYear() % 100;
let pdfTitle = `${nextReportId}-${day}${month}${year}-${hours}${minutes}${seconds}.pdf`;
const pdfPath = `./${pdfTitle}`;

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
}

if(true){
  // load template_message from template.md file
  let template_message = readFileSync(`template_${report_type}.md`, 'utf8');
  template_message = template_message.replace('{{report_number}}', nextReportId);
  console.log(template_message)
  console.log(pdfPath); 
  await sendToSlack(pdfPath, slackChannel, template_message, pdfTitle);
}