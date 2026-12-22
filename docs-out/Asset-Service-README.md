---
title: "Asset Service"
subtitle: "UPYOG Asset Management Module · Version 2.0.0"
---

**Java 17 · Spring Boot 3.2.2 · License: MIT**

The **Asset Service** is part of the UPYOG application. It gives employees a digital interface to register, manage, assign, dispose of and maintain assets for Urban Local Bodies (ULBs). It has been upgraded to LTS (Long Term Support) versions of Java and Spring Boot.

## Quick Start

**Prerequisites:** Java 17+, Maven 3.6+, PostgreSQL 12+, Apache Kafka 2.8+.

## Introduction

The module lets employees manage the full asset lifecycle.

**Core features**

- **Asset Registration** – full registration with documents and address details.
- **Asset Search and Management** – advanced search with multiple filters.
- **Asset Assignment** – assign assets to employees, with a full audit trail.
- **Asset Disposal** – disposal process with approval workflows.
- **Asset Maintenance** – track maintenance activities and schedules.
- **Depreciation Calculation** – automated depreciation processing.
- **Workflow Integration** – workflow support for all asset operations; authorised employees verify and approve as configured.
- **Document Management** – attach and manage documents for all asset operations.
- **Localization** – state-level and tenant-level messages.
- **Dynamic Configuration** – configuration fetched from MDMS.

**UPYOG services used**

| Service | Purpose |
|---|---|
| eGov-mdms | Master data management |
| eGov-persister | Data persistence layer |
| eGov-idgen | ID generation |
| eGov-user | User management |
| eGov-localization | Multi-language support |
| eGov-workflow-service | Workflow management |
| eGov-filestore | Document storage |

## Architecture

| Item | Technology |
|---|---|
| Framework | Spring Boot 3.2.2 |
| Java | 17 (LTS) |
| Database | PostgreSQL |
| Message queue | Apache Kafka |
| Build tool | Maven |
| API documentation | OpenAPI 3.0 (Swagger) |
| Validation | Jakarta Bean Validation |

## API Documentation

| Area | Endpoint | Purpose |
|---|---|---|
| Asset | `POST /v1/assets/_create` | Create new asset |
| | `POST /v1/assets/_update` | Update existing asset |
| | `POST /v1/assets/_search` | Search assets with filters |
| Assignment | `POST /v1/assets/assignment/_create` | Create asset assignment |
| | `POST /v1/assets/assignment/_update` | Update asset assignment |
| | `POST /v1/assets/assignment/_search` | Search asset assignments |
| Disposal | `POST /v1/disposal/_create` | Create asset disposal |
| | `POST /v1/disposal/_update` | Update asset disposal |
| | `POST /v1/disposal/_search` | Search asset disposals |
| Maintenance | `POST /maintenance/v1/_create` | Create maintenance record |
| | `POST /maintenance/v1/_update` | Update maintenance record |
| | `POST /maintenance/v1/_search` | Search maintenance records |
| Depreciation | `POST /v1/assets/depreciation/_process` | Trigger depreciation calculation |
| | `POST /v1/assets/depreciation/list` | Get depreciation history |

## Database Schema

| Table | Contents |
|---|---|
| `eg_asset_assetdetails` | Main asset information |
| `eg_asset_document` | Asset documents |
| `eg_asset_addressDetails` | Asset address information |
| `eg_asset_assignmentdetails` | Asset assignments |
| `eg_asset_disposal_details` | Asset disposal records |
| `eg_asset_maintenance_details` | Asset maintenance records |
| `eg_asset_auditdetails` | Audit trail |

The service uses Flyway for migrations. Scripts are in `src/main/resources/db/migration/main/`.

## Service Configuration

```properties
server.context-path=/asset-services
server.servlet.context-path=/asset-services
server.port=8098
app.timezone=UTC
```
