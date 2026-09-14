export interface JobCardProfile {
  jobCard: string;
  title: string;
  company: string;
  city: string;
  salary: string;
  description: string;
  link: string;
  greetButton: string;
}

export const bossSiteProfile: JobCardProfile = {
  jobCard: "li.job-card-wrapper, .job-card-wrapper, .job-card-box",
  title: ".job-name, .job-title, [class*='job-name']",
  company: ".company-name, .company-info .name, [class*='company-name']",
  city: ".job-area, .job-location, [class*='job-area']",
  salary: ".salary, .job-salary, [class*='salary']",
  description: ".job-card-footer, .job-info, .job-detail, [class*='job-card']",
  link: "a[href*='job_detail'], a[href*='/job/']",
  greetButton: ".btn-startchat, .start-chat-btn, [class*='startchat'], [class*='start-chat']",
};

export interface EnterpriseProfile {
  match: (url: URL) => boolean;
  title: string;
  company: string;
  description: string;
}

export const enterpriseProfiles: EnterpriseProfile[] = [
  { match: (url) => url.hostname.includes("bytedance"), title: "h1, [class*='job-title'], [class*='position-title']", company: "[class*='company-name'], .company", description: "[class*='job-description'], [class*='job-detail'], main" },
  { match: (url) => url.hostname.includes("tencent"), title: "h1, .position-title, [class*='job-title']", company: ".company-name, [class*='company']", description: ".job-description, .position-detail, main" },
  { match: (url) => url.hostname.includes("alibaba"), title: "h1, [class*='position-title'], [class*='job-title']", company: "[class*='company-name'], .company", description: "[class*='job-description'], [class*='position-description'], main" },
];

export const genericEnterpriseProfile: EnterpriseProfile = {
  match: () => true,
  title: "h1, [class*='job-title'], [class*='position-title']",
  company: "[class*='company-name'], [class*='company'], .company",
  description: "[class*='job-description'], [class*='job-detail'], [class*='position-description'], article, main",
};

export function getEnterpriseProfile(url: URL) {
  return enterpriseProfiles.find((profile) => profile.match(url)) ?? genericEnterpriseProfile;
}
