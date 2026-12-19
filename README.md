# PlayBeat Global Ecosystem

A production-oriented full-stack sales, CRM, commerce, automation, wallet, and cloud-operations platform built with React 19, Vite 8, Express 4, Cloudflare Workers, and Cloudflare D1/R2.

## Overview

PlayBeat connects local ecosystem state with external business services and provides dashboards for:

- Lead and CRM management
- WhatsApp and Meta operations
- Campaign and automation controls
- Wallet, payments, trade, and transaction workflows
- Cloudflare DNS, R2, D1, and zone monitoring
- Google Cloud and Google OAuth status
- Polar checkout and product management
- Qatom fulfilment and storefront catalogue search
- Storefront and digital catalogue integrations
- Sales-agent reporting and outreach workflows

### 5 Autonomous AI Sales Agents

This platform includes five specialized autonomous AI sales agents that operate 24/7:

| Agent | ID | Mission | Role |
|-------|-----|---------|------|
| **Agent 01** | `agent-01-intelligence` | Global Business Intelligence & Prospecting | Discovers qualified global business opportunities, researches companies, identifies decision-makers, and builds prospect profiles |
| **Agent 02** | `agent-02-development` | Business Development & Customer Acquisition | Converts qualified prospects, conducts discovery conversations, presents solutions, and maintains communication channels |
| **Agent 03** | `agent-03-quotation` | Quotation & Commercial Proposal Specialist | Generates professional quotations, customized proposals, technical scopes of work, and project milestones |
| **Agent 04** | `agent-04-negotiation` | Sales Negotiation & Revenue Closing | Negotiates within limits, guides customers through checkout, generates payment links, and verifies payments |
| **Agent 05** | `agent-05-fulfillment` | Customer Success & Project Fulfillment | Ensures completed sales progress to fulfillment, coordinates delivery teams, tracks milestones, and obtains customer acceptance |

The application is usable with demo/local state when provider credentials are absent. Provider-backed features return explicit configuration or connectivity state rather than exposing credentials to the browser.

## Technology Stack

### Frontend
| Technology | Version | Purpose |
|------------|---------|---------|
| React | 19.x | UI component framework |
| TypeScript | 7.x | Type-safe JavaScript |
| Vite | 8.x | Build tool and dev server |
| Tailwind CSS | 4.x | Utility-first CSS framework |
| lucide-react | 0.5xx | SVG icon library |
| motion | 12.x | Animation library |

### Backend / Infrastructure
| Technology | Version | Purpose |
|------------|---------|---------|
| Node.js | 22.x | Server runtime |
| Express | 4.x | Web application framework |
| Cloudflare Workers | 4.x | Serverless runtime |
| Cloudflare D1 | SQLite | Primary database |
| Cloudflare R2 | S3-compatible | Object storage |
| Pino | 11.x | Structured logging |
| Helmet | 9.x | Security headers |
| Express Rate Limit | 8.x | API rate limiting |

### AI / Integrations

#### NVIDIA Technologies
| Technology | Version | Purpose |
|------------|---------|---------|
| NVIDIA Gemini API | v1beta1 | AI insights, lead scoring, draft content generation, executive reporting |
| NVIDIA Inference API | Latest | LLM inference for autonomous agent reasoning and conversation |
| NVIDIA NIM | Latest | Pre-trained model deployment and management |
| NVIDIA Triton Inference Server | Latest | High-throughput model serving, ensemble routing |
| NVIDIA TensorRT-LLM | Latest | Optimized LLM inference for production |
| vLLM | Latest | High-throughput LLM serving cluster |
| CUDA-Q | Latest | Quantum circuit simulation and optimization for complex problem solving |

#### Cloud & Infrastructure
| Technology | Purpose |
|------------|---------|
| Google GenAI | Alternative AI insights engine |
| Meta Graph API | WhatsApp Cloud API, Conversions API |
| Resend | Email delivery for outreach |
| TRON Grid API | USDT TRC-20 payment verification |
| Qatom API | Agentic commerce platform |
| Polar.sh | Payment gateway |
| GitHub | Storefront catalog source |
| MongoDB | Lead, quote, payment, project storage |
| Neon Object Storage | R2-compatible persistent storage |

### Data Storage Layers

#### MongoDB (Sales Routes)
5 MongoDB collections for autonomous sales agents:

| Bucket | Collection | Indexes | Agent |
|--------|-----------|---------|-------|
| **leads** | `prospects` | `{id:1}`, `{score:-1, stage:1}`, `{company:1}` | Agent 01 |
| **prospects** | `customer_interactions` | `{id:1}`, `{lead_id:1}`, `{status:1}` | Agent 02 |
| **quotes** | `quotes` | `{id:1}`, `{reference:1}`, `{status:1}` | Agent 03 |
| **payments** | `payments` | `{id:1}`, `{txid:1}`, `{status:1}` | Agent 04 |
| **projects** | `projects` | `{id:1}`, `{status:1}`, `{delivered_at:-1}` | Agent 05 |

#### Neon Object Storage Buckets
| Bucket | Purpose | Access |
|--------|---------|--------|
| `uploads` | File uploads | private |
| `leads` | Lead data storage | private |
| `prospects` | Prospect profiles | private |
| `quotes` | Quote documents | private |
| `payments` | Payment records | private |
| `projects` | Project files | private |

### Testing & Quality
| Technology | Purpose |
|------------|---------|
| Vitest | Test framework |
| Supertest | HTTP testing |
| ESBuild | Bundler for tests |
| ESLint | Code linting |
| TypeScript | Static type checking |

### NVIDIA GPU Infrastructure

The PlayBeat AI Sales Force operates on NVIDIA GPU infrastructure for high-performance AI inference:

| Component | Version | Purpose |
|------------|---------|---------|
| NVIDIA CUDA | 12.x | GPU parallel computing platform |
| NVIDIA TensorRT-LLM | Latest | Optimized LLM inference |
| NVIDIA Triton Inference Server | Latest | Model serving and orchestration |
| NVIDIA NIM | Latest | Pre-trained model deployment |
| vLLM | Latest | High-throughput LLM serving |
| CUDA-Q | Latest | Quantum circuit simulation and optimization |

**GPU Compute Features:**
- Dynamic inference scheduling across multiple models
- Model routing based on task requirements
- Automatic memory management for concurrent agent execution
- GPU health monitoring and workload redistribution
- Fallback to CPU for graceful degradation

**AI Models Deployed:**
- Business research and opportunity identification
- Lead qualification and scoring
- Commercial reasoning and negotiation
- Document and quotation generation
- Customer communication and engagement

## Requirements

- Node.js 22 or later
- npm 10 or later
- Git
- Cloudflare account with Workers, D1, and R2 permissions
- Optional: Provider accounts for Gemini, Google, Meta, Polar, Qatom, GitHub storefront access, and Resend

## Quick Start

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Open `http://localhost:3000`. The development server runs Express and Vite together.

For production frontend build:

```powershell
npm run build
npm start
```

`npm start` is intended for the Node/Express server. Set `NODE_ENV=production` before starting it so Express serves `dist/` instead of Vite middleware.

To run the production server in Docker, create `.env` as above and run:

```powershell
docker compose up --build -d
docker compose ps
docker compose logs -f app
```

The Compose setup exposes the app on `http://localhost:3000`, checks `/api/health`, and stores local state in a persistent named volume. Provider credentials remain in the host `.env` file and are not copied into the image.

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start the Express/Vite development server |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:coverage` | Generate test coverage |
| `npm run lint` | Run TypeScript checking |
| `npm run build` | Build the production frontend |
| `npm start` | Start the production Express entrypoint |
| `npm run preview` | Preview the Vite bundle |
| `npm run audit:dependencies` | Audit production npm dependencies |
| `npm run clean` | Remove generated build output |

## Project Structure

```text
src/                    React application, views, components, types, and API client
├── App.tsx              Main application component with routing
├── main.tsx             React entry point
├── index.css            Global styles and Tailwind config
├── types.ts             TypeScript type definitions
├── lib/                 Utility libraries and API client
│   └── api.ts           Typed browser API client
├── data/                Static data (avatars, market data)
└── components/          UI components
    ├── App.tsx          Main app container
    ├── Header.tsx       Top navigation bar
    ├── Sidebar.tsx      Navigation sidebar
    └── views/           Page-level components

server/                  Provider integrations, database, OAuth, and sales-agent logic
├── server.ts            Express app composition and local entrypoint
├── worker.ts            Cloudflare Worker entrypoint with PIN gate
├── db.ts                Local ecosystem state and database mutations
├── ai.ts                Gemini AI integration for insights and lead scoring
├── cloudflare.ts        Cloudflare zones, DNS, R2, and ecosystem discovery
├── meta.ts              Meta Graph API and WhatsApp Cloud API integration
├── gcp.ts               Google Cloud and OAuth configuration
├── polar.ts             Polar checkout and product integration
├── qatom.ts             Qatom fulfilment and catalogue integration
├── storefront.ts        Verified storefront catalog sources
├── oauthHelpers.ts      OAuth state and in-memory session handling
├── requestValidation.ts Zod schemas for request validation
├── neon.ts              Neon database configuration
├── mongo.ts             MongoDB integration utilities
├── agent-engine.ts      Agent lifecycle management
├── agents/              5 Autonomous AI Sales Agents
│   ├── index.ts         Agent factory and orchestration
│   ├── types.ts         Agent type definitions
│   ├── base.ts          Base agent class with task loop and memory
│   ├── memory.ts        Persistent agent memory system
│   ├── queue.ts         Task queue management
│   ├── registry.ts      Agent registration and discovery
│   ├── orchestration.ts Global agent coordination
│   │
│   ├── agent01-intelligence.ts    # Lead discovery & prospects
│   ├── agent02-development.ts     # Lead conversion & discussions
│   ├── agent03-quotation.ts       # Quotes, proposals, pricing
│   ├── agent04-negotiation.ts     # Negotiations, payments, closings
│   └── agent05-fulfillment.ts     # Project delivery & acceptance
├── salesagent.ts        D1-backed sales-agent routes, queue, and reporting
└── storage.ts           Storage abstraction layer

migrations/              D1 and database migration files
public/                  Static public assets
tests/                   Vitest and Supertest coverage
.github/workflows/       GitHub Actions quality gate
wrangler.toml            Cloudflare Worker configuration
package.json             NPM dependencies and scripts
```

## Key Modules

### Core Application
- `src/lib/api.ts` - Typed browser API client with error handling
- `src/components/views/*.tsx` - Individual dashboard views and panels

### Database & State
- `server/db.ts` - Local ecosystem state (JSON-backed) with D1 integration
- `server/agents/memory.ts` - Persistent agent memory system
- `migrations/` - D1 schema migrations

### Provider Integrations
- `server/cloudflare.ts` - Cloudflare zones, DNS, R2, D1, KV, Workers
- `server/meta.ts` - Meta Graph API, Conversions API, WhatsApp Cloud API
- `server/gcp.ts` - Google Cloud Platform and OAuth configuration
- `server/polar.ts` - Polar.sh checkout and product management
- `server/qatom.ts` - Qatom agentic commerce and MCP integration
- `server/storefront.ts` - Verified storefront catalog from GitHub

### Authentication & Security
- `server/oauthHelpers.ts` - OAuth state, sessions, and cookie handling
- `worker.ts` - Entry gate with PIN protection and session management
- `server/requestValidation.ts` - Zod schemas for secure input validation

### Sales Agent System
- `server/salesagent.ts` - D1-backed sales agent API routes and daily cycles
- `server/agents/` - Complete autonomous 5-agent implementation
  - **Agent 01**: Business intelligence, lead prospecting, waterfall enrichment
  - **Agent 02**: Lead conversion, customer development, discovery calls
  - **Agent 03**: Quotation engine, pricing rules, proposal generation
  - **Agent 04**: Negotiation, payment verification via TRON Grid, order closing
  - **Agent 05**: Project fulfillment, delivery tracking, customer acceptance

## 5 AI Sales Agents - Detailed Functions

### Agent 01 - Global Business Intelligence & Prospecting
**Purpose:** Discovers qualified global business opportunities

**Key Functions:**
- `discoverOpportunities()` - Finds businesses worldwide using approved sources
- `researchCompany()` - Analyzes company operations and identifies decision-makers
- `analyzeRequirements()` - Identifies potential customer requirements
- `calculateValue()` - Computes potential customer value
- `buildProfile()` - Creates qualified prospect profiles
- `initiateOutreach()` - Starts compliant, personalized communication

### Agent 02 - Business Development & Customer Acquisition
**Purpose:** Converts qualified prospects into active sales opportunities

**Key Functions:**
- `receiveLeads()` - Processes leads from Agent 01
- `engageCustomer()` - Initiates business conversations
- `conductDiscovery()` - Structured requirement gathering
- `presentSolutions()` - Relevant product/service presentation
- `scheduleMeetings()` - Demo and meeting coordination
- `followUp()` - Automated follow-up scheduling

### Agent 03 - Quotation & Commercial Proposal Specialist
**Purpose:** Generates professional commercial proposals

**Key Functions:**
- `generateQuote()` - Creates quotations with pricing, taxes, discounts
- `buildProposal()` - Customized business proposals
- `createScope()` - Technical scope of work documents
- `defineMilestones()` - Project milestone planning
- `calculateMargins()` - Expected margin calculations
- `verifyPricing()` - Enforces pricing floors and discount limits

### Agent 04 - Sales Negotiation & Revenue Closing
**Purpose:** Converts approved opportunities into verified paid orders

**Key Functions:**
- `negotiate()` - Negotiates within predefined limits
- `guideCheckout()` - Guides customers through payment
- `generatePaymentLink()` - Creates secure payment requests
- `verifyPayment()` - TRON Grid USDT payment verification
- `updateOpportunity()` - Tracks negotiation status
- `triggerFulfillment()` - Initiates fulfillment workflow

### Agent 05 - Customer Success, Project Fulfillment & Handover
**Purpose:** Ensures successful project delivery

**Key Functions:**
- `verifyOrder()` - Confirms order and payment status
- `createProject()` - Generates project records
- `assignTeam()` - Coordinates delivery teams
- `trackMilestones()` - Monitors delivery progress
- `communicateStatus()` - Provides updates to customers
- `obtainAcceptance()` - Customer sign-off
- `identifyRepeat()` - Finds repeat purchase opportunities

## Configuration

Copy `.env.example` to `.env` and populate only the integrations you use. Never commit `.env`, private keys, access tokens, S3 credentials, or OAuth secrets.

| Variable | Purpose |
|----------|---------|
| `GEMINI_API_KEY` | Gemini AI insights, lead scoring, and draft generation |
| `APP_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth and callback origin |
| `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_CLOUD_PROJECT_ID`, `GOOGLE_CLOUD_API_KEY` | Google OAuth and GCP configuration |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE_DOMAIN` | Cloudflare control-plane operations |
| `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_R2_ENDPOINT`, `CLOUDFLARE_R2_BUCKET` | R2/S3-compatible object storage |
| `META_ACCESS_TOKEN`, `META_SYSTEM_USER_ID`, `META_WABA_ID`, `META_WA_PHONE_NUMBER_ID`, `META_DATASET_ID`, `META_PIXEL_ID`, `META_PAGE_ID`, `META_IG_ACCOUNT_ID`, `META_CATALOG_ID`, `META_BUSINESS_ID` | Meta CAPI and WhatsApp Cloud API |
| `POLAR_ACCESS_TOKEN`, `POLAR_ORGANIZATION_ID` | Polar payment gateway |
| `QATOM_API_KEY`, `QATOM_FULFILMENT_TOKEN`, `QATOM_API_BASE`, `QATOM_MCP_URL`, `QATOM_CLIENT_ID`, `QATOM_CLIENT_SECRET` | Qatom API and fulfilment |
| `GITHUB_TOKEN`, `PLAYBEAT_STORE_REPO`, `PLAYBEAT_STORE_BRANCH` | GitHub-backed storefront catalog |
| `ADMIN_TOKEN`, `PLAYBEAT_PIN` | Sales-agent and Worker access controls |
| `RESEND_API_KEY`, `OWNER_EMAIL`, `SENDER_CHANNEL`, `SENDER_FROM`, `SENDER_NAME`, `SENDER_ADDRESS` | Outreach email delivery and sender identity |
| `USDT_ADDRESS` | TRON TRC-20 USDT wallet address |
| `TRONGRID_API_KEY` | TRON Grid API for payment verification |
| `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Cloudflare R2 S3-compatible credentials |
| `NVIDIA_API_KEY` | NVIDIA Inference API, NIM, and TensorRT-LLM access |
| `NVIDIAGEMINI_API_KEY` | Alternative Gemini API key for AI insights |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | AWS S3-compatible storage credentials |
| `cfat_*` | Cloudflare API token for live DNS/R2 operations |
| `EAAPath...` | Meta Graph API access token for WhatsApp and CAPI |
| `PORT`, `NODE_ENV`, `DISABLE_HMR`, `CLOUDFLARE_WORKER` | Local and Worker runtime behavior |

In production, store secrets in the Cloudflare Worker secret store or the Node hosting platform's secret manager. Public identifiers such as account IDs and project IDs are not secrets; private credentials are never included in `wrangler.toml`.

## Configuration Values

### Sales Agent Defaults (wrangler.toml vars)
```toml
DAILY_SALES_TARGET = "3"           # Target sales per day
DAILY_REVENUE_TARGET = "1000"      # Target USD revenue per day
MONTHLY_REVENUE_TARGET = "30000"   # Target USD revenue per month
MONTHLY_TX_TARGET = "90"           # Number of monthly transactions
DAILY_OUTREACH_CAP = "40"          # Maximum outreach per day
DAILY_NEW_LEADS_TARGET = "10"      # New leads target per day
```

### Access Credentials
```toml
PLAYBEAT_PIN = "102201"             # 6-digit operator PIN
ADMIN_TOKEN = "admin-token-secret-change-in-production"  # API Bearer token
```

### Cloud Infrastructure
```toml
APP_URL = "https://org.playbeat.digital"
SITE_URL = "https://playbeat.digital"
CLOUDFLARE_ACCOUNT_ID = "334b708ffc14a0b4d48ebfa47634b423"
CLOUDFLARE_R2_ENDPOINT = "https://334b708ffc14a0b4d48ebfa47634b423.r2.cloudflarestorage.com"
CLOUDFLARE_R2_BUCKET = "playbeat-digital-assets"
USDT_ADDRESS = "TGTiqyvzVeJ2epbcugsY5o2YdbAX6k4M59"  # TRON TRC-20 USDT wallet
```

## API Endpoints

### Health & State
- `GET /api/health` - Health check
- `GET /api/state` - Full ecosystem state
- `GET /api/markets` - Current cryptocurrency prices

### Sales Agent API (/api/sales/)
- `GET /api/sales/health` - Sales agent health status
- `POST /api/sales/leads` - Create new leads
- `GET /api/sales/leads` - List all leads
- `POST /api/sales/leads/:id/score` - Score and enrich a lead
- `GET /api/sales/queue` - Outreach queue for approval
- `POST /api/sales/outreach/:id/approve` - Approve an outreach message
- `POST /api/sales/outreach/:id/mark-sent` - Mark outreach as sent
- `POST /api/sales/cycle/morning` - Run morning prospecting cycle
- `POST /api/sales/cycle/evening` - Run evening processing cycle
- `GET /api/sales/report` - Daily sales report (Markdown/JSON)
- `GET /api/sales/catalog` - Product catalog
- `POST /api/sales/quotes` - Generate a quote
- `POST /api/sales/quotes/:id/sent` - Mark quote as sent
- `POST /api/sales/payments` - Claim a payment (txid required)
- `GET /api/sales/payments` - List payments
- `POST /api/sales/sales/:id/delivery` - Update delivery status

### CRM & Communications
- `POST /api/leads` - Create CRM lead
- `PATCH /api/leads/:id` - Update lead
- `DELETE /api/leads/:id` - Archive lead
- `POST /api/leads/enrich-all` - Waterfall enrichment batch

### WhatsApp Hub
- `POST /api/whatsapp/send` - Send WhatsApp message

### Crypto & Trading
- `POST /api/trade` - Execute trade
- `POST /api/wallet/transaction` - Wallet transaction

### Cloud Operations
- `GET /api/cloudflare/overview` - Cloudflare account overview
- `POST /api/cloudflare/zone/ensure` - Ensure DNS zone
- `POST /api/cloudflare/dns` - Create DNS record
- `DELETE /api/cloudflare/dns/:zoneId/:recordId` - Delete DNS record
- `POST /api/cloudflare/cache/purge` - Purge cache
- `POST /api/cloudflare/r2/buckets` - Create R2 bucket
- `GET /api/cloudflare/r2/objects` - List R2 objects
- `POST /api/cloudflare/r2/snapshot` - Backup to R2

### Meta Business
- `GET /api/meta/overview` - Meta account overview
- `POST /api/meta/sync` - Sync Meta data
- `POST /api/meta/capi/event` - Send Conversions API event
- `POST /api/meta/whatsapp/send` - Send WhatsApp Cloud message

### Payments & Commerce
- `GET /api/polar/overview` - Polar.sh overview
- `POST /api/polar/products` - Create verified product
- `POST /api/polar/checkout` - Create checkout session

### Storefront
- `GET /api/storefront/overview` - Storefront verification
- `POST /api/storefront/sync` - Sync storefront catalog
- `GET /api/storefront/catalog` - Search products
- `GET /api/storefront/catalog-search` - Qatom catalog search
- `POST /api/storefront/catalog-search` - Qatom catalog search
- `POST /api/qatom/fulfil/service-quote` - Generate service quote
- `POST /api/qatom/fulfil/sku-verify` - Verify SKU

### AI & Insights
- `POST /api/ai/insights` - Generate Gemini executive insights
- `POST /api/ai/score-lead/:id` - AI lead scoring
- `POST /api/ai/draft-reply` - Draft WhatsApp reply

### Authentication
- `GET /api/auth/url` - Get Google OAuth URL
- `GET /api/auth/status` - OAuth status
- `GET/POST /auth/callback` - OAuth callback
- `POST /api/auth/logout` - Logout

## Security

- Never commit credentials or private export files
- Treat all webhook, form, OAuth, and API payloads as untrusted
- Keep provider operations server-side
- Use constant-time comparisons for bearer tokens and signed values
- Restrict production access with `PLAYBEAT_PIN`, OAuth, or an identity provider
- Rotate exposed credentials immediately and revoke old versions
- Investigate failures using the `x-request-id` request correlation header

## Testing

Vitest and Supertest test Express routes and OAuth state behavior without live provider credentials. Coverage gates protect the database and request-validation modules.

```powershell
npm test
npm run test:coverage
```

External provider behavior should be covered through focused mocks or contract fixtures. Tests must not require production secrets or make live payment, messaging, or cloud mutations.

## Continuous Integration

GitHub Actions runs independent test/coverage, typecheck, production build, and dependency-audit jobs on pushes and pull requests. A failing check does not block the other jobs from reporting their results. Dependabot checks npm packages and GitHub Actions weekly.

## Cloudflare Deployment

Review `wrangler.toml`, `worker.ts`, and the D1 migrations before deployment.

```powershell
npm ci
npm run build
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put META_ACCESS_TOKEN
npx wrangler secret put POLAR_ACCESS_TOKEN
npx wrangler secret put QATOM_API_KEY
npx wrangler secret put PLAYBEAT_PIN
npx wrangler deploy
```

Apply migrations and validate D1 bindings in the target environment before accepting traffic.

## Access

### Production Login
- **URL:** `https://org.playbeat.digital/pin`
- **PIN:** `102201`

### API Access
- **Admin Token:** `admin-token-secret-change-in-production`
- **Base URL:** `https://org.playbeat.digital`

## Operations

See:
- `CONTRIBUTING.md`: Development and pull-request requirements
- `CHANGELOG.md`: Release history
- `RUNBOOK.md`: Secret rotation, deployment, rollback, monitoring, and incident procedures

## License

This project is distributed under the Apache License 2.0. See [LICENSE](./LICENSE) for the full text.