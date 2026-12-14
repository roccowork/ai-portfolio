/**
 * Site configuration: Cloud Infrastructure Engineer brand, navigation,
 * flagship production infrastructure services, utilities, and skill stack.
 * Work statuses are strictly factual: production = live real system, demo = mock data.
 */

export const BRAND = {
  name: 'LiuXD Infra',
  nameEn: 'Cloud & Web3 Infrastructure',
  tagline: 'Cloud Infrastructure & Web3 Tools',
  slogan: 'Build reproducible, observable, and resilient cloud infrastructure.',
  sloganEn: 'AWS · Terraform · Kubernetes · Linux & Networking',
  assistant: 'Infra Assistant',
};

export const PROFILE = {
  role: 'Cloud Infrastructure Engineer',
  headline: 'Cloud Infrastructure Engineer — AWS, Terraform, Kubernetes & Networking',
  intro:
    '11+ years in enterprise networking and Linux systems. This platform runs 24/7 on a self-managed Kubernetes (k3s) + Argo CD cluster, powering live public engineering tools (Web3 RPC Observatory & AWS VPC Terraform Planner) backed by Prometheus alerting, zero-exposure hardening, and encrypted off-site backups.',
  github: 'https://github.com/roccowork/ai-portfolio',
  resume: 'https://cv.liuxd.dev/resume/resume-cloud-en.html',
};

/**
 * Self-hosted Umami analytics (cookieless, no personal data).
 */
export const ANALYTICS = {
  src: 'https://stats.liuxd.dev/insight.js',
  websiteId: 'a3329527-bc76-4157-bbf2-fab0bcba0492',
};

/** Top & Footer Navigation */
export const NAV = [
  { name: 'Observatory', href: '/observatory/' },
  { name: 'Tools', href: '/tools/' },
  { name: 'Live Infra', href: '/ops-agent/' },
  { name: 'Architecture', href: '/#projects' },
  { name: 'Postmortems', href: 'https://cv.liuxd.dev/postmortems/' },
  { name: 'About', href: '/about/' },
];

export type WorkStatus = 'production' | 'demo' | 'offline';

export const STATUS_LABEL: Record<WorkStatus, string> = {
  production: 'Live in Production',
  demo: 'Demo Data',
  offline: 'Archived',
};

export interface Work {
  id: string;
  name: string;
  summary: string;
  status: WorkStatus;
  highlights: string[];
  stack: string[];
  demo?: { href: string; label: string; hint?: string } | 'chat';
}

export const PROJECTS: Work[] = [
  {
    id: 'observatory',
    name: 'Web3 RPC & AI API Real-Time Observatory',
    summary:
      'Continuous real-time telemetry probing 20 public Web3 JSON-RPC endpoints (Ethereum, Arbitrum, Base, Optimism, Solana) and major AI/Cloud APIs every 2 minutes from a live Kubernetes cluster—with a public read-only JSON API.',
    status: 'production',
    highlights: [
      'Executes real eth_blockNumber and getSlot RPC queries to compute per-chain Sync Lag, catching silent-stale nodes even when HTTP 200 is returned',
      'Tracks rolling 24-sample history per endpoint to compute live uptime %, average latency, and P95 latency with zero LLM or third-party API fees',
      'Global 30-second cooldown on manual refresh prevents probe abuse while keeping public read-only telemetry fast and cache-backed',
    ],
    stack: ['Python', 'FastAPI', 'httpx', 'JSON-RPC', 'Kubernetes', 'Vue'],
    demo: {
      href: '/observatory/',
      label: 'Open Live Observatory',
      hint: 'Real-time block heads, Sync Lag, P95 latency & public JSON API',
    },
  },
  {
    id: 'vpc-planner',
    name: 'AWS VPC Subnet Planner & Terraform Generator',
    summary:
      'Interactive multi-AZ AWS VPC CIDR calculator with deterministic bitwise allocation, AWS 5-IP subnet reservation accounting, FinOps NAT Gateway cost trade-offs, and downloadable production Terraform HCL.',
    status: 'production',
    highlights: [
      'Automatically aligns subnet boundaries across 2 or 3 AZs (Public / Private App / Private DB) and calculates exact AWS usable IPs (block size minus 5)',
      'Built-in FinOps NAT Gateway selector compares $0 dev, Single NAT (~$32.85/mo), and Multi-AZ HA NAT architectures directly in generated HCL',
      'Supports optional EKS load balancer discovery tags (kubernetes.io/role/elb) plus one-click export to .tf, Markdown, and JSON',
    ],
    stack: ['AWS VPC', 'Terraform HCL', 'CIDR / Networking', 'FinOps', 'TypeScript', 'Vitest'],
    demo: {
      href: '/tools/vpc-planner/',
      label: 'Launch VPC Planner',
      hint: 'Design multi-AZ subnets and download ready-to-apply vpc.tf',
    },
  },
  {
    id: 'gitops',
    name: 'Self-Hosted Production Kubernetes & GitOps Platform',
    summary:
      'The production infrastructure powering this entire site: single-node k3s managed declaratively by Argo CD, automated GitHub Actions CI/CD, zero-exposure management plane hardening, Prometheus/Blackbox alerting, and daily encrypted R2 backups.',
    status: 'production',
    highlights: [
      'CI holds zero cluster credentials—it only updates image tags in Git; rollbacks are a single git revert (~1 minute recovery)',
      'Zero public exposure for Argo CD and Grafana (removed public Ingress; accessible strictly via encrypted SSH tunnels)',
      'kube-prometheus-stack, Alertmanager upstream dependency inhibition, cert-manager auto-TLS, and daily restic encrypted backups to Cloudflare R2',
    ],
    stack: [
      'k3s / Kubernetes',
      'Argo CD',
      'GitHub Actions',
      'Kustomize',
      'Prometheus',
      'cert-manager',
      'restic',
    ],
    demo: {
      href: '/gitops/',
      label: 'Inspect Architecture & DORA Metrics',
      hint: 'Live deployment replay, real configs, and DORA delivery metrics',
    },
  },
  {
    id: 'ops-agent',
    name: 'Guardrailed AIOps Incident Triage & Auto-Remediation',
    summary:
      'An automated on-call assistant wired to Prometheus and the Kubernetes API. When alerts fire, it inspects metrics, pod events, and redacted logs to diagnose root cause—auto-healing only safe allowlisted actions while routing high-risk operations to Telegram for human approval.',
    status: 'production',
    highlights: [
      'Code-enforced security boundaries: read-only K8s RBAC ServiceAccount, namespace allowlists, and log redaction before any LLM call',
      'Strict Human-in-the-Loop (HITL) approval workflow via Telegram for disruptive remediations, backed by a 6-hour per-object auto-heal cooldown',
      'Validated with a 21-scenario fault-injection evaluation suite built on consistent cluster snapshots',
    ],
    stack: ['Kubernetes API', 'Prometheus', 'Python', 'FastAPI', 'Telegram Bot', 'RBAC'],
    demo: {
      href: '/ops-agent/',
      label: 'Open Live Ops Wall & Triage',
      hint: 'Real-time cluster telemetry (15s refresh) and live read-only diagnostics',
    },
  },
];

export const OTHER_WORKS: Work[] = [
  {
    id: 'gateway',
    name: 'Lightweight API Budget & Rate-Limit Gateway',
    summary:
      'Internal API gateway enforcing per-IP daily quotas, separated public/operator spend caps, token accounting, and Prometheus metrics for all AI calls on this cluster.',
    status: 'production',
    highlights: [],
    stack: ['Python', 'httpx', 'SQLite', 'Prometheus'],
    demo: {
      href: '/gateway/',
      label: 'View Live Usage & Quotas',
      hint: 'Reads directly from the local accounting ledger',
    },
  },
  {
    id: 'rag',
    name: 'Runbook Hybrid RAG & Evaluation Suite',
    summary:
      'Hybrid BM25 + vector search (RRF fusion) over the cluster operational runbooks, backed by automated retrieval & groundedness evaluation benchmarks.',
    status: 'production',
    highlights: [],
    stack: ['Python', 'BM25', 'RRF', 'Evaluation'],
    demo: {
      href: '/rag/',
      label: 'View Eval Benchmarks',
      hint: 'Historical retrieval accuracy and test cases',
    },
  },
];

export const SKILLS = [
  {
    group: 'Cloud & Networking',
    items: [
      'AWS (VPC, IAM, EC2, ALB, RDS, S3)',
      'TCP/IP, DNS, TLS, VLAN / VPN',
      'Firewalls, UFW / iptables, Traefik / Nginx',
      'Zero-Exposure SSH Tunneling & fail2ban',
    ],
  },
  {
    group: 'IaC & GitOps',
    items: [
      'Terraform (Modules, Remote State, Drift)',
      'GitHub Actions (CI/CD & OIDC)',
      'Argo CD & Kustomize',
      'Ansible Roles & Vault',
    ],
  },
  {
    group: 'Containers & Linux',
    items: [
      'Kubernetes (k3s / kubeadm / EKS)',
      'Docker Multi-Stage Builds',
      'Helm, RBAC, Probes & Ingress',
      'Ubuntu / Debian Hardening & IO Triage',
    ],
  },
  {
    group: 'Observability & Automation',
    items: [
      'Prometheus, PromQL & Grafana',
      'Alertmanager Inhibition & Blackbox',
      'restic Encrypted Backups (R2 / S3)',
      'Python (FastAPI / httpx) & Bash',
    ],
  },
];
