import { ES_MX } from './translations.es-MX';

type DeepStringRecord<T> = { [K in keyof T]: T[K] extends string ? string : DeepStringRecord<T[K]> };

/** El tipo obliga a que el inglés tenga exactamente las mismas claves que el español. */
export const EN: DeepStringRecord<typeof ES_MX> = {
  app: { name: 'RetoFit', tagline: 'Group weight-loss challenges built on consistency' },
  common: {
    save: 'Save', cancel: 'Cancel', continue: 'Continue', back: 'Back', loading: 'Loading…',
    retry: 'Retry', close: 'Close', saved: 'Changes saved', or: 'or', optional: 'optional',
  },
  tabs: { home: 'Home', challenges: 'Challenges', leaderboard: 'Leaderboard', rewards: 'Rewards', profile: 'Profile', log: 'Log progress' },
  auth: {
    loginTitle: 'Sign in', loginSubtitle: 'Pick up your challenge where you left off',
    email: 'Email', password: 'Password', displayName: "What's your name?",
    passwordHint: 'At least 8 characters, with letters and numbers.',
    login: 'Sign in', google: 'Continue with Google', noAccount: "Don't have an account?", createAccount: 'Create account',
    haveAccount: 'Already have an account?', forgot: 'Forgot your password?',
    registerTitle: 'Create your account', registerSubtitle: 'Join challenges with friends or start your own',
    register: 'Sign up', acceptTerms: 'By signing up you accept that your health data is private by default and only you decide who sees it.',
    checkEmailTitle: 'Check your email', checkEmailBody: 'We sent a link to {{email}} to confirm your account. Open it on this device.',
    forgotTitle: 'Reset your password', forgotSubtitle: "We'll email you a link to create a new one.",
    sendLink: 'Send link', linkSent: 'If an account exists for {{email}}, you will get a link in a few minutes.',
    resetTitle: 'New password', newPassword: 'New password', confirmPassword: 'Confirm password',
    updatePassword: 'Update password', passwordUpdated: 'Your password was updated.',
    passwordsDontMatch: "Passwords don't match.", backToLogin: 'Back to sign in',
  },
  validation: {
    required: 'This field is required.', email: 'Enter a valid email.',
    password: 'Use at least 8 characters, with letters and numbers.', nameLength: 'Use between 1 and 60 characters.',
    height: 'Enter a height between 50 and 260 cm.',
  },
  errors: {
    generic: 'Something went wrong. Please try again shortly.',
    network: "We couldn't reach the server. Check your connection.",
    offline: "You're offline. You'll see the last saved data.",
    invalidCredentials: 'Wrong email or password.',
    emailNotConfirmed: 'Confirm your email before signing in. Check your inbox.',
    emailTaken: 'An account with that email already exists.',
    weakPassword: 'Password is too weak. Use at least 8 characters, with letters and numbers.',
    rateLimited: 'Too many attempts. Wait a few minutes.',
    forbidden: "You don't have permission to do this.",
  },
  home: {
    greetingMorning: 'Good morning, {{name}}', greetingAfternoon: 'Good afternoon, {{name}}', greetingEvening: 'Good evening, {{name}}',
    noChallengesTitle: "You're not in a challenge yet",
    noChallengesBody: 'Create a challenge for your group or join with the code you were given.',
    goToChallenges: 'Go to Challenges',
  },
  challenges: {
    title: 'My challenges', emptyTitle: 'Your challenges will show up here',
    emptyBody: 'Soon you will be able to create challenges and invite your group with a code.',
  },
  leaderboard: { title: 'Leaderboard', emptyTitle: 'No leaderboard yet', emptyBody: 'The leaderboard appears when you are in an active challenge.' },
  rewards: { title: 'Rewards', emptyTitle: 'No rewards yet', emptyBody: "Here you'll see your challenges' rewards and how close you are." },
  log: { title: 'Log progress', emptyTitle: 'Join a challenge first', emptyBody: "You'll be able to log your weight once you're in an active challenge." },
  profile: {
    title: 'Profile', edit: 'Edit profile', displayName: 'Name', height: 'Height (cm)', heightHelp: 'Optional. Only used for health warnings and never shared.',
    settings: 'Settings', logout: 'Sign out', logoutConfirm: 'Sign out? Data saved on this device will be deleted.',
    privacyNote: 'Your weight is private by default. You decide per challenge whether to share it.',
  },
  settings: {
    title: 'Settings', language: 'Language', theme: 'Theme', themeSystem: 'Automatic', themeLight: 'Light', themeDark: 'Dark',
    unit: 'Weight unit', kg: 'Kilograms (kg)', lb: 'Pounds (lb)', install: 'Install the app', version: 'Version {{version}}',
    about: 'About',
  },
  pwa: {
    updateAvailable: 'A new version of RetoFit is available.', update: 'Update',
    installTitle: 'Install RetoFit', installed: 'RetoFit is already installed on this device.',
    installNow: 'Install now',
    iosTitle: 'iPhone and iPad (Safari)',
    iosSteps: '1. Open RetoFit in Safari. 2. Tap the Share button. 3. Choose "Add to Home Screen". 4. Tap "Add".',
    androidTitle: 'Android (Chrome)',
    androidSteps: '1. Open RetoFit in Chrome. 2. Tap the ⋮ menu. 3. Choose "Install app" or "Add to Home screen".',
    windowsTitle: 'Windows (Chrome or Edge)',
    windowsSteps: '1. Open RetoFit in Chrome or Edge. 2. Click the install icon in the address bar. 3. Confirm with "Install".',
    macTitle: 'macOS (Safari, Chrome or Edge)',
    macSteps: 'Safari: File menu › "Add to Dock". Chrome or Edge: install icon in the address bar.',
  },
  setup: {
    title: 'Server not configured',
    body: "This copy of RetoFit doesn't have the Supabase URL or public key. Follow DEPLOYMENT.md to set them up.",
  },
  notFound: { title: 'Page not found', body: "The link you opened doesn't exist.", home: 'Go home' },
};
