// Terms of service and privacy policy. Same commitments as the previous text, tidied up and split into the two documents.
// Each section: { id, group, title, body: [ string | { label, text } | { list: [...] } ] }
export const UPDATED = 'December 2026';

export const INTRO = 'OneTap (“we”, “our” or “us”) is run by Chivera Technologies Ltd. These terms explain the rules for using OneTap, and the privacy policy explains what information we collect, how we use it and the choices you have.';

export const SECTIONS = [
  {
    id: 'account', group: 'Terms of service', title: 'Your account',
    body: [
      { label: 'Keep your login safe', text: 'You are responsible for keeping your password safe. We store passwords securely (hashed, never in plain text), but you must not share your login details. We are not liable for anything that happens because someone else used them.' },
      { label: 'Fraud', text: 'Accounts involved in malicious or fraudulent activity will be blocked without notice.' },
    ],
  },
  {
    id: 'service', group: 'Terms of service', title: 'Using our services',
    body: [
      { label: 'Delivery', text: 'We aim to deliver every purchase instantly. Delays on the networks and providers we work with are outside our control. If something is slow or goes wrong, contact support or ask PAY ENGINE in the app.' },
      { label: 'Wrong details', text: 'We cannot refund purchases sent to the wrong phone number, meter number or smart card number. Please check before you pay.' },
      { label: 'ID checks', text: 'By using our identity (KYC) services, you authorise us to check the details you provide against approved databases.' },
      { label: 'Limitation of liability', text: 'OneTap is a platform for convenience. We are not liable for losses caused by service downtime, failures at banks or payment partners during transfers, or unauthorised access to your device.' },
    ],
  },
  {
    id: 'use', group: 'Privacy policy', title: 'How we use your information',
    body: ['We use the information we collect to:', { list: ['Provide, maintain and improve our services', 'Process transactions and send you related information', 'Detect, investigate and prevent fraud', 'Comply with our legal obligations'] }],
  },
  {
    id: 'sharing', group: 'Privacy policy', title: 'Who we share it with',
    body: ['We do not sell your personal information. We only share it with:', { list: ['Service providers who help us run OneTap (for example payment, network and identity partners)', 'Regulators and authorities when the law requires it'] }, 'No one else.'],
  },
  {
    id: 'rights', group: 'Privacy policy', title: 'Your rights',
    body: ['Under the Nigeria Data Protection Act 2023, you have the right to:', { list: ['Access your personal data', 'Correct data that is wrong', 'Ask us to delete your data', 'Delete your account (Profile → Delete my account)'] }],
  },
  {
    id: 'retention', group: 'Privacy policy', title: 'How long we keep it',
    body: ['We keep your information only as long as we need it to:', { list: ['Provide our services', 'Meet our legal obligations', 'Resolve disputes', 'Enforce our agreements'] }],
  },
  {
    id: 'contact', group: 'Privacy policy', title: 'Contact us',
    body: ['Questions about these terms or this policy? Email us at support@onetapng.com, or use “Chat with support” in the app.'],
  },
  {
    id: 'note', group: 'From the creator', title: 'A note from the creator',
    body: ['If you can read this, then I did it! It gives me immense joy that you can sit wherever you are and use this piece of software with ease, running on its own. At 3am, when I’m fast asleep and you need a top-up, it’s there, with or without me. That is every creator’s joy. Thank you, and enjoy OneTap by Chivera.'],
  },
];
