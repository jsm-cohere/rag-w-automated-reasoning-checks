# Cloud Architecture — AWS Deployment

This document describes how the RAG application maps onto AWS services.

## Architecture Diagram

```mermaid
flowchart TD
    subgraph Client
        U[User Browser]
    end

    subgraph Static Hosting
        CF[CloudFront CDN]
        S3W[S3 — Static Website\nReact build artifacts]
    end

    subgraph Document Storage
        S3D[S3 — Raw Documents\nPDFs, DOCX, etc.]
    end

    subgraph Ingestion Pipeline
        L1[Lambda — Ingest Trigger\nOn S3 upload event]
        BP[Bedrock — Cohere embed-english-v3.0\nChunk + Embed documents]
        OS[OpenSearch Serverless\nVector Store]
    end

    subgraph Query Pipeline
        APIGW[API Gateway\nREST endpoint]
        L2[Lambda — Query Handler]
        BPQ[Bedrock — Cohere embed-english-v3.0\nEmbed user query]
        RR[Bedrock — Cohere rerank-english-v3.0\nRerank candidates]
        BC[Bedrock — Cohere command-a-03-2025\nGenerate answer]
    end

    U -->|HTTPS| CF
    CF --> S3W

    U -->|POST /query| APIGW
    APIGW --> L2
    L2 --> BPQ
    BPQ -->|query vector| OS
    OS -->|top-K candidates| L2
    L2 --> RR
    RR -->|top-N chunks| L2
    L2 --> BC
    BC -->|answer + sources| L2
    L2 --> APIGW

    S3D -->|upload event| L1
    L1 --> BP
    BP -->|embedded chunks| OS
```

## Service Mapping

| Current (local) | AWS equivalent |
|---|---|
| `public/vector-store.json` | OpenSearch Serverless collection (vector engine) |
| Cohere API — `embed-english-v3.0` | Bedrock — Cohere `embed-english-v3.0` |
| Cohere API — `rerank-english-v3.0` | Bedrock — Cohere `rerank-english-v3.0` |
| Cohere API — `command-a-03-2025` | Bedrock — Cohere `command-a-03-2025` |
| `scripts/ingest.ts` (local CLI) | Lambda triggered by S3 `ObjectCreated` event |
| `Docs/` folder | S3 bucket (raw documents) |
| Vite dev server / local build | S3 + CloudFront (static hosting) |

## Data Flow

### Ingestion (one-time / on upload)
1. Raw documents uploaded to the **S3 documents bucket**
2. S3 event triggers the **ingest Lambda**
3. Lambda chunks the document and calls **Bedrock Cohere embed** to produce vectors
4. Embedded chunks are written to **OpenSearch Serverless** as vector documents

### Query (per user request)
1. User submits a question from the React app served via **CloudFront → S3**
2. Request hits **API Gateway**, routed to the **query Lambda**
3. Lambda embeds the query via **Bedrock Cohere embed** (`search_query` input type)
4. Cosine similarity search against **OpenSearch Serverless** returns top-K candidates
5. **Bedrock Cohere rerank** re-scores candidates, returning top-N chunks
6. **Bedrock Cohere command** generates a grounded answer from the chunks
7. Answer and source references returned to the browser

## Notes

- OpenSearch Serverless uses the vector engine (k-NN) collection type — no cluster management required
- All Bedrock calls stay within the AWS network; no outbound Cohere API traffic
- IAM roles on each Lambda should follow least-privilege: S3 read, Bedrock `InvokeModel`, OpenSearch data access policy
- CloudFront distribution should have an OAC (Origin Access Control) so the S3 website bucket is not publicly accessible directly
