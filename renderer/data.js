window.DEMO = {
  leads: [
    { id: 'L1', ws: 'datix', name: 'Alex R.', org: 'Northwind Retail (demo)', platform: 'LinkedIn', need: 'Wants a Power BI sales dashboard', why: 'They are a retail company looking to modernize their sales data analysis.', score: 75, stage: 'Replied', next: 'Schedule a demo call', owner: 'linkedin', when: '2h ago' },
    { id: 'L2', ws: 'datix', name: 'Jane D.', org: 'Tech Innovators (demo)', platform: 'Facebook', need: 'Need help with AI chatbots', why: 'Their startup is focused on AI and automation.', score: 85, stage: 'Contacted', next: 'Send a proposal', owner: 'facebook', when: '1h ago' },
    { id: 'L3', ws: 'xactgen', name: 'Bob M.', org: 'SmartHome Solutions (demo)', platform: 'Instagram', need: 'Looking for computer vision projects', why: 'They specialize in home automation and security.', score: 90, stage: 'Meeting', next: 'Discuss potential projects', owner: 'social', when: '30m ago' },
    { id: 'L4', ws: 'xactgen', name: 'Sara L.', org: 'DataQuest (demo)', platform: 'TikTok', need: 'Edge AI on Raspberry Pi', why: 'They are interested in IoT and embedded systems.', score: 80, stage: 'Won', next: 'Start a project', owner: 'social', when: '15m ago' },
    { id: 'L5', ws: 'datix', name: 'Tom H.', org: 'MarketLink (demo)', platform: 'Website', need: 'Excel dashboards', why: 'They need to streamline their reporting processes.', score: 70, stage: 'New', next: 'Follow up email', owner: 'leads', when: '2d ago' },
    { id: 'L6', ws: 'xactgen', name: 'Ella G.', org: 'VisionAI (demo)', platform: 'LinkedIn', need: 'AI development', why: 'They are a tech company focusing on AI applications.', score: 88, stage: 'Replied', next: 'Send a demo', owner: 'linkedin', when: '1d ago' },
    { id: 'L7', ws: 'datix', name: 'Chris K.', org: 'WebWorks (demo)', platform: 'Facebook', need: 'Web and mobile apps', why: 'They are a digital agency expanding their services.', score: 72, stage: 'Contacted', next: 'Schedule a meeting', owner: 'facebook', when: '24h ago' },
    { id: 'L8', ws: 'xactgen', name: 'Miles W.', org: 'DataGenius (demo)', platform: 'Instagram', need: 'Data analytics', why: 'They need to improve their data processing capabilities.', score: 78, stage: 'Meeting', next: 'Discuss next steps', owner: 'social', when: '1h 30m ago' },
    { id: 'L9', ws: 'datix', name: 'Nina B.', org: 'AI Hub (demo)', platform: 'TikTok', need: 'LLM chatbots', why: 'They are developing chatbot solutions for various industries.', score: 82, stage: 'Won', next: 'Begin implementation', owner: 'social', when: '45m ago' },
    { id: 'L10', ws: 'xactgen', name: 'David S.', org: 'TechSage (demo)', platform: 'Website', need: 'Power BI dashboards', why: 'They want to enhance their data visualization tools.', score: 74, stage: 'New', next: 'Send an email', owner: 'leads', when: '3d ago' },
    { id: 'L11', ws: 'datix', name: 'Sophie N.', org: 'SmartSolutions (demo)', platform: 'LinkedIn', need: 'Edge AI on ESP32', why: 'They focus on small, low-power devices.', score: 87, stage: 'Contacted', next: 'Send more details', owner: 'linkedin', when: '2d 1h ago' },
    { id: 'L12', ws: 'xactgen', name: 'Michael H.', org: 'InnovateAI (demo)', platform: 'Facebook', need: 'Computer vision projects', why: 'They are a research institute working on AI.', score: 83, stage: 'Meeting', next: 'Propose a project', owner: 'facebook', when: '2d 15m ago' },
    { id: 'L13', ws: 'datix', name: 'Olivia P.', org: 'DataVentures (demo)', platform: 'Instagram', need: 'AI development', why: 'They are a venture capital firm investing in AI startups.', score: 89, stage: 'Won', next: 'Start a project', owner: 'social', when: '1h 45m ago' },
    { id: 'L14', ws: 'xactgen', name: 'James R.', org: 'WebCraft (demo)', platform: 'TikTok', need: 'Web and mobile apps', why: 'They are a digital agency expanding their offerings.', score: 71, stage: 'New', next: 'Follow up email', owner: 'social', when: '2d 30m ago' }
  ],
  approvals: [
    { id: 'A1', ws: 'datix', agent: 'linkedin', kind: 'Post', platform: 'LinkedIn', title: 'AI and Data Analytics', text: 'Explore how AI can transform your business processes. Learn more at datixai.com.', level: 1, created: '12 min ago' },
    { id: 'A2', ws: 'xactgen', agent: 'facebook', kind: 'Comment reply', platform: 'Facebook', title: 'Chatbot Solutions', text: 'We specialize in LLM chatbots. Start a project at xactgenai.com.', level: 0, created: '25 min ago' },
    { id: 'A3', ws: 'datix', agent: 'social', kind: 'DM reply', platform: 'Instagram', title: 'Power BI Dashboards', text: 'Enhance your data visualization with Power BI. Visit datixai.com for more info.', level: 1, created: '30 min ago' },
    { id: 'A4', ws: 'xactgen', agent: 'chief', kind: 'Outreach draft', platform: 'LinkedIn', title: 'AI Development', text: 'Discover the latest in AI development. Connect with us at xactgenai.com.', level: 0, created: '45 min ago' },
    { id: 'A5', ws: 'datix', agent: 'linkedin', kind: 'Post', platform: 'LinkedIn', title: 'Web and Mobile Apps', text: 'We build innovative web and mobile apps. Learn more at datixai.com.', level: 1, created: '1h ago' },
    { id: 'A6', ws: 'xactgen', agent: 'facebook', kind: 'Comment reply', platform: 'Facebook', title: 'Computer Vision Projects', text: 'Our experts can help with computer vision. Contact us at xactgenai.com.', level: 0, created: '1h 15m ago' },
    { id: 'A7', ws: 'datix', agent: 'social', kind: 'DM reply', platform: 'Instagram', title: 'Edge AI on Raspberry Pi', text: 'Power your IoT devices with edge AI. Visit datixai.com for more info.', level: 1, created: '1h 30m ago' },
    { id: 'A8', ws: 'xactgen', agent: 'chief', kind: 'Outreach draft', platform: 'LinkedIn', title: 'Data Analytics', text: 'Transform your data with advanced analytics. Connect with us at xactgenai.com.', level: 0, created: '1h 45m ago' }
  ],
  posts: [
    { id: 'P1', ws: 'datix', platform: 'LinkedIn', day: 0, time: '09:30', title: 'AI and Data Analytics', status: 'Published' },
    { id: 'P2', ws: 'xactgen', platform: 'Facebook', day: 1, time: '09:00', title: 'Chatbot Solutions', status: 'Published' },
    { id: 'P3', ws: 'datix', platform: 'Instagram', day: 2, time: '09:15', title: 'Power BI Dashboards', status: 'Published' },
    { id: 'P4', ws: 'xactgen', platform: 'TikTok', day: 3, time: '09:45', title: 'AI Development', status: 'Published' },
    { id: 'P5', ws: 'datix', platform: 'Website', day: 4, time: '09:30', title: 'Web and Mobile Apps', status: 'Published' },
    { id: 'P6', ws: 'xactgen', platform: 'LinkedIn', day: 5, time: '09:00', title: 'Computer Vision Projects', status: 'Published' },
    { id: 'P7', ws: 'datix', platform: 'Facebook', day: 6, time: '09:15', title: 'Edge AI on Raspberry Pi', status: 'Published' },
    { id: 'P8', ws: 'xactgen', platform: 'Instagram', day: 0, time: '09:30', title: 'Data Analytics', status: 'Published' },
    { id: 'P9', ws: 'datix', platform: 'TikTok', day: 1, time: '09:45', title: 'LLM Chatbots', status: 'Published' },
    { id: 'P10', ws: 'xactgen', platform: 'Website', day: 2, time: '09:30', title: 'Web and Mobile Apps', status: 'Published' },
    { id: 'P11', ws: 'datix', platform: 'LinkedIn', day: 3, time: '09:00', title: 'AI Development', status: 'Published' },
    { id: 'P12', ws: 'xactgen', platform: 'Facebook', day: 4, time: '09:15', title: 'Computer Vision Projects', status: 'Published' }
  ],
  inbox: [
    { id: 'M1', ws: 'datix', platform: 'Facebook', type: 'Comment', from: 'TechEnthusiast', text: 'Can you provide more info on AI chatbots?', when: '5 min ago', status: 'New' },
    { id: 'M2', ws: 'xactgen', platform: 'Instagram', type: 'DM', from: 'SmartHomeUser', text: 'Interest in edge AI on Raspberry Pi.', when: '10 min ago', status: 'Answered' },
    { id: 'M3', ws: 'datix', platform: 'LinkedIn', type: 'Comment', from: 'DataGuru', text: 'Looking for Power BI dashboards.', when: '15 min ago', status: 'New' },
    { id: 'M4', ws: 'xactgen', platform: 'TikTok', type: 'DM', from: 'VisionAI', text: 'Need help with computer vision projects.', when: '20 min ago', status: 'Answered' },
    { id: 'M5', ws: 'datix', platform: 'Website', type: 'Comment', from: 'WebDeveloper', text: 'Interested in web and mobile apps.', when: '25 min ago', status: 'New' },
    { id: 'M6', ws: 'xactgen', platform: 'Facebook', type: 'Comment', from: 'AIStartup', text: 'Looking for AI development services.', when: '30 min ago', status: 'Answered' },
    { id: 'M7', ws: 'datix', platform: 'Instagram', type: 'DM', from: 'DataAnalyst', text: 'Need data analytics solutions.', when: '35 min ago', status: 'New' },
    { id: 'M8', ws: 'xactgen', platform: 'LinkedIn', type: 'Comment', from: 'ChatbotBuilder', text: 'Interest in LLM chatbots.', when: '40 min ago', status: 'Answered' }
  ],
  activity: [
    { agent: 'chief', ws: 'datix', text: 'Scheduled a meeting with Alex R. for tomorrow.', when: '2 min ago' },
    { agent: 'archivist', ws: 'xactgen', text: 'Updated the project database with latest information.', when: '5 min ago' },
    { agent: 'linkedin', ws: 'datix', text: 'Sent a follow-up email to Jane D.', when: '10 min ago' },
    { agent: 'facebook', ws: 'xactgen', text: 'Responded to a comment from SmartHomeUser.', when: '15 min ago' },
    { agent: 'social', ws: 'datix', text: 'Scheduled a demo call with Bob M.', when: '20 min ago' },
    { agent: 'chief', ws: 'xactgen', text: 'Approved the outreach draft for AI Development.', when: '25 min ago' },
    { agent: 'archivist', ws: 'datix', text: 'Archived old leads data.', when: '30 min ago' },
    { agent: 'linkedin', ws: 'xactgen', text: 'Sent a proposal to Tech Innovators.', when: '35 min ago' },
    { agent: 'facebook', ws: 'datix', text: 'Posted a new article on web and mobile apps.', when: '40 min ago' },
    { agent: 'social', ws: 'xactgen', text: 'Responded to a DM from VisionAI.', when: '45 min ago' },
    { agent: 'chief', ws: 'datix', text: 'Scheduled a meeting with Tom H. for next week.', when: '50 min ago' },
    { agent: 'archivist', ws: 'xactgen', text: 'Updated the activity log with recent activities.', when: '55 min ago' },
    { agent: 'linkedin', ws: 'datix', text: 'Scheduled a meeting with Sara L. for tomorrow.', when: '1h ago' },
    { agent: 'facebook', ws: 'xactgen', text: 'Posted a new article on chatbot solutions.', when: '1h 5 min ago' }
  ]
};
