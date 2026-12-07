/** Goal roles and how each data source describes them (see D6, D7). */

export interface RoleConfig {
  readonly id: string;
  readonly name: string;
  /** SO survey DevType values; empty if the survey lacks the role */
  readonly devTypes: readonly string[];
  /**
   * Survey respondents in this role are biased towards coders: keep only
   * role-specific skills and down-weight the survey as a cross-check.
   */
  readonly surveyCrossCheckOnly?: boolean;
  /** O*NET-SOC occupation codes */
  readonly onet?: readonly string[];
}

export const ROLES: readonly RoleConfig[] = [
  { id: "fullstack-developer", name: "Full-stack developer", devTypes: ["Developer, full-stack"] },
  { id: "backend-developer", name: "Back-end developer", devTypes: ["Developer, back-end"] },
  { id: "frontend-developer", name: "Front-end developer", devTypes: ["Developer, front-end"] },
  { id: "mobile-developer", name: "Mobile developer", devTypes: ["Developer, mobile"] },
  { id: "devops-engineer", name: "DevOps engineer", devTypes: ["DevOps engineer or professional"] },
  { id: "cloud-engineer", name: "Cloud infrastructure engineer", devTypes: ["Cloud infrastructure engineer"] },
  { id: "data-engineer", name: "Data engineer", devTypes: ["Data engineer"] },
  { id: "data-scientist", name: "Data scientist", devTypes: ["Data scientist"] },
  { id: "ai-ml-engineer", name: "AI/ML engineer", devTypes: ["AI/ML engineer", "Developer, AI apps or physical AI"] },
  { id: "qa-engineer", name: "QA / test engineer", devTypes: ["Developer, QA or test"] },
  { id: "software-architect", name: "Software architect", devTypes: ["Architect, software or solutions"] },
  {
    id: "engineering-manager",
    name: "Engineering manager",
    devTypes: ["Engineering manager"],
    surveyCrossCheckOnly: true,
    onet: ["11-3021.00"], // Computer and Information Systems Managers
  },
  {
    id: "project-manager",
    name: "Project manager",
    devTypes: ["Project manager"],
    surveyCrossCheckOnly: true,
    onet: ["13-1082.00", "15-1299.09"], // Project Management Specialists, IT Project Managers
  },
  { id: "product-manager", name: "Product manager", devTypes: ["Product manager"], surveyCrossCheckOnly: true },
  {
    id: "business-analyst",
    name: "Business analyst",
    devTypes: ["Data or business analyst"], // one combined type in the survey
    surveyCrossCheckOnly: true,
    onet: ["13-1111.00"], // Management Analysts (O*NET files business analysts here)
  },
  {
    id: "bi-analyst",
    name: "BI analyst",
    devTypes: ["Data or business analyst"],
    surveyCrossCheckOnly: true,
    onet: ["15-2051.01"], // Business Intelligence Analysts
  },
  { id: "systems-analyst", name: "Systems analyst", devTypes: [], onet: ["15-1211.00"] }, // Computer Systems Analysts
];

/** Weight of an O*NET "In Demand" technology in a role profile. */
export const ONET_IN_DEMAND_WEIGHT = 0.6;
/** Survey support is multiplied by this for cross-check-only roles. */
export const SURVEY_CROSS_CHECK_FACTOR = 0.5;
