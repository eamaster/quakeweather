// Reviewed public destinations. Never infer a public URL from a developer's Git remote.
export const project = {
  publicRepository: 'eamaster/quakeweather',
  donationHandle: 'hesam_innovation',
  recipient: 'Dreamwebapp',
};

// Local builds use reviewed metadata. GitHub builds must also match the public push event.
export function supportLinks(repository: string | null = project.publicRepository, config = project) {
  const { publicRepository, donationHandle, recipient } = config;
  if (repository !== publicRepository || !/^[a-z\d]+(?:-[a-z\d]+)*\/[a-z\d_-][a-z\d._-]*$/i.test(publicRepository)) {
    return { github: null, donation: null };
  }
  return {
    github: `https://github.com/${publicRepository}`,
    donation: recipient.trim() && /^[a-z\d][a-z\d_-]*$/i.test(donationHandle)
      ? `https://nowpayments.io/donation/${donationHandle}` : null,
  };
}

export const copy = {
  title: 'Support Independent Innovation',
  intro: 'Help keep QuakeWeather’s earthquake maps and weather data open to everyone.',
  star: 'Star on GitHub',
  shortStar: 'Star',
  discover: 'Help others discover this project by giving it a star on GitHub.',
  support: 'Support this project',
  contribute: `Optional contributions help keep the map reliable and fund improvements. Choose your amount on NOWPayments, which lists ${project.recipient} as the recipient.`,
  terms: 'You can use every feature for free. Contributions don’t guarantee new features or services.',
  external: 'Opens in a new tab',
  offline: 'Connect to the internet to open external links.',
  dismiss: 'Not now',
  close: 'Close support dialog',
};
