// Seeds a throwaway TeamX data folder with invented demo data for reel screenshots.
// Usage: node seed_demo.js <userDataDir>   (run the app once on that folder first so it exists)
'use strict';
const fs = require('fs');
const path = require('path');
const dir = path.join(process.argv[2], 'data');
const f = path.join(dir, 'datix.json');
const d = JSON.parse(fs.readFileSync(f, 'utf8'));
const now = Date.now(), ago = m => new Date(now - m * 60e3).toISOString();

d.prospects = [
  { id: 'S1', source: 'hn', title: 'Northwind Robotics | Computer vision engineer | Remote', org: 'Northwind Robotics (demo)', text: 'We are building smart shelf cameras for retail and need help with object detection on edge devices.', status: 'Briefed', score: 88, brief: 'Edge camera product, needs object detection on small devices. Close match to our FIRO and SecretEye work.', url: '', at: ago(18) },
  { id: 'S2', source: 'remoteok', title: 'IoT Engineer (ESP32, LoRa)', org: 'Contoso Field Tech (demo)', text: 'Field sensors for building maintenance, wireless readings to a web dashboard.', status: 'Briefed', score: 82, brief: 'Wireless sensors to a live web view: same pattern as our LoRa airflow system.', url: '', at: ago(25) },
  { id: 'S3', source: 'arbeitnow', title: 'LLM Application Developer', org: 'Fabrikam Learning (demo)', text: 'Chat tutor for language learners, voice practice.', status: 'New', url: '', at: ago(31) },
  { id: 'S4', source: 'remotive', title: 'Senior Staff ML Engineer, Ads Ranking', org: 'Big Platform Co (demo)', text: 'Large in-house team role.', status: 'Dismissed', brief: 'In-house staff role at a large company, not a partner fit.', url: '', at: ago(40) }
];
const demoApprovals = [
  { id: 'AR1', agent: 'scout', kind: 'Outreach draft', platform: 'Email', title: 'Northwind Robotics (Hacker News)', status: 'Pending', level: 0, prospectId: 'S1',
    review: 'Chief: Accurate, short and specific. Ready for you to send.',
    text: 'Hi, I saw you are adding object detection to smart shelf cameras. Our team ships detection models on Raspberry Pi class devices (our FIRO system runs on one with 97.5% accuracy). Happy to share how we would approach a small first milestone. Message us or visit datixai.com.', at: ago(12) },
  { id: 'AR2', agent: 'facebook', kind: 'Comment reply', platform: 'Facebook', title: 'Reply to a page comment', status: 'Pending', level: 1, messageId: 'M1',
    review: 'Chief: Friendly, answers the question, no prices.',
    text: 'Thanks for asking! Yes, we build AI chatbots that answer from your own documents and run on your own server if you prefer. What would you like it to handle first?', at: ago(9) },
  { id: 'AR3', agent: 'linkedin', kind: 'Post', platform: 'LinkedIn', title: 'Wildfire detection on an $80 computer', status: 'Pending', level: 1,
    review: 'Chief: Facts match our portfolio. Good call to action.',
    text: 'Wildfires grow fast, and most cameras only record. FIRO is our detection system that runs on an $80 Raspberry Pi, spots fire in real time with 97.5% accuracy and alerts a team without any cloud. Building a device that needs to see and decide on its own? Message us or visit datixai.com', at: ago(6) }
];
d.approvals = [...demoApprovals, ...d.approvals.filter(a => a.demo)];
d.activity = [
  { agent: 'chief', text: 'Meeting closed: 3 drafts reviewed and waiting for your approval.', at: ago(2) },
  { agent: 'chief', text: 'Reviewed "Wildfire detection on an $80 computer" (LinkedIn). Facts match our portfolio.', at: ago(3) },
  { agent: 'scout', text: 'Brief written for Northwind Robotics (demo): edge object detection, fit 88.', at: ago(5) },
  { agent: 'facebook', text: 'Drafted a reply to a page comment about AI chatbots.', at: ago(7) },
  { agent: 'leads', text: 'New lead from a Facebook comment: chatbot for a clinic (demo), score 74.', at: ago(8) },
  { agent: 'archivist', text: 'Found FIRO and SecretEye notes for the team.', at: ago(10) },
  { agent: 'chief', text: 'Plan: answer new messages, draft one LinkedIn post, find 3 edge AI prospects.', at: ago(11) },
  ...d.activity
].slice(0, 40);
d.runs = [{ id: 'R1', started: ago(11), finished: ago(2), summary: 'Answer new messages, one LinkedIn post, three edge AI prospects', tasks: [] }];
fs.writeFileSync(f, JSON.stringify(d, null, 1));
console.log('seeded', f);
