const entityDefinitions = [
  ["digital-channels", "A-100100", "N-digital-channels", "Digital Channels", "APPLICATION", "critical", "Digital Banking", "Customer web and mobile entry point for treasury and payment services."],
  ["api-gateway", "A-100110", "N-api-gateway", "Enterprise API Gateway", "SERVICE", "critical", "Platform Engineering", "Routes and protects internal APIs with throttling and policy enforcement."],
  ["identity", "A-100120", "N-identity", "Customer Identity", "SERVICE", "critical", "Identity & Access", "Authenticates customers and issues scoped access tokens."],
  ["payments", "A-200100", "N-payments", "Payment Orchestrator", "SERVICE", "critical", "Payments", "Coordinates domestic payments, validation, posting, and settlement."],
  ["wire-transfer", "A-200110", "N-wire-transfer", "Wire Transfer Service", "SERVICE", "critical", "Payments", "Processes high-value domestic and international wire instructions."],
  ["treasury", "A-200120", "N-treasury", "Treasury Position Service", "SERVICE", "high", "Treasury", "Calculates intraday cash positions and liquidity projections."],
  ["fraud", "A-300100", "N-fraud", "Fraud Decision Engine", "SERVICE", "critical", "Financial Crime", "Scores payment activity using behavioral and transaction signals."],
  ["sanctions", "A-300110", "N-sanctions", "Sanctions Screening", "SERVICE", "critical", "Financial Crime", "Screens counterparties and payment instructions against watchlists."],
  ["risk-profile", "A-300120", "N-risk-profile", "Customer Risk Profile", "SERVICE", "high", "Risk Technology", "Supplies consolidated customer risk and due-diligence attributes."],
  ["ledger-sync", "A-400100", "N-ledger-sync", "Ledger Posting Service", "SERVICE", "critical", "Core Banking", "Posts authorized financial movements to the enterprise ledger."],
  ["reconciliation", "A-400110", "N-reconciliation", "Reconciliation Service", "SERVICE", "high", "Operations", "Reconciles payment, settlement, and general-ledger balances."],
  ["notifications", "A-500100", "N-notifications", "Notification Service", "SERVICE", "medium", "Client Communications", "Sends customer and operations notifications across approved channels."],
  ["audit-service", "A-500110", "N-audit-service", "Audit Evidence Service", "SERVICE", "high", "Cyber Governance", "Captures immutable business and administrative audit evidence."],
  ["monitoring", "A-500120", "N-monitoring", "Operations Monitoring", "SERVICE", "high", "Site Reliability", "Aggregates health, latency, error, and dependency telemetry."],
  ["reporting", "A-600100", "N-reporting", "Regulatory Reporting", "APPLICATION", "high", "Regulatory Technology", "Produces regulatory and management reports from governed data."],
  ["payment-db", "A-700100", "N-payment-db", "Payment Ledger Database", "DATABASE", "critical", "Core Banking", "System of record for payment state, posting references, and settlement status."],
  ["customer-db", "A-700110", "N-customer-db", "Customer Profile Database", "DATABASE", "critical", "Customer Data", "Protected customer identity, entitlement, and profile data store."],
  ["risk-db", "A-700120", "N-risk-db", "Risk Model Store", "DATABASE", "high", "Risk Technology", "Versioned fraud and customer-risk model configuration store."],
  ["treasury-db", "A-700130", "N-treasury-db", "Treasury Position Database", "DATABASE", "high", "Treasury", "Current and projected cash-position data store."],
  ["audit-db", "A-700140", "N-audit-db", "Audit Evidence Archive", "DATABASE", "high", "Cyber Governance", "Immutable audit archive with retention and legal-hold controls."],
  ["event-bus", "A-800100", "N-event-bus", "Enterprise Event Bus", "MESSAGING", "critical", "Integration Platform", "Kafka backbone for payment, risk, monitoring, and audit events."],
  ["notification-queue", "A-800110", "N-notification-queue", "Notification Queue", "MESSAGING", "medium", "Client Communications", "Durable JMS queue for customer notification requests."],
  ["recon-queue", "A-800120", "N-recon-queue", "Reconciliation Queue", "MESSAGING", "high", "Operations", "Durable queue for settlement and reconciliation work."],
  ["document-store", "A-900100", "N-document-store", "Payment Document Store", "STORAGE", "high", "Payments", "Encrypted storage for payment instructions and supporting evidence."],
  ["watchlist-feed", "A-900110", "N-watchlist-feed", "External Watchlist Feed", "EXTERNAL", "critical", "Financial Crime", "Approved external sanctions and politically exposed persons data feed."],
  ["email-provider", "A-900120", "N-email-provider", "External Email Provider", "EXTERNAL", "medium", "Client Communications", "External provider used for transactional customer email."],
  ["hsm", "A-900130", "N-hsm", "Enterprise Key Service", "SERVICE", "critical", "Cryptographic Services", "Hardware-backed signing and encryption key operations."],
  ["access-analytics", "A-500130", "N-access-analytics", "Access Pattern Analytics", "SERVICE", "high", "Cyber Analytics", "Monitors service and data access patterns for anomalous behavior."],
  ["change-control", "A-500140", "N-change-control", "Change Control Service", "SERVICE", "medium", "Platform Governance", "Tracks approved changes and deployment evidence for critical services."],
  ["data-lake", "A-700150", "N-data-lake", "Governed Analytics Lake", "STORAGE", "high", "Enterprise Data", "Governed analytical store for risk, operations, and reporting workloads."]
];

const dependencyDefinitions = [
  ["digital-channels", "api-gateway", "HTTP"], ["api-gateway", "identity", "HTTP"],
  ["api-gateway", "payments", "HTTP"], ["api-gateway", "wire-transfer", "HTTP"],
  ["api-gateway", "treasury", "HTTP"], ["identity", "customer-db", "Mongo DB"],
  ["identity", "hsm", "CUSTOM"], ["payments", "fraud", "HTTP"],
  ["payments", "ledger-sync", "HTTP"], ["payments", "payment-db", "Mongo DB"],
  ["payments", "event-bus", "Kafka"], ["payments", "document-store", "Amazon S3"],
  ["payments", "notifications", "JMS"], ["wire-transfer", "sanctions", "HTTP"],
  ["wire-transfer", "fraud", "HTTP"], ["wire-transfer", "ledger-sync", "HTTP"],
  ["wire-transfer", "document-store", "Amazon S3"], ["wire-transfer", "event-bus", "Kafka"],
  ["treasury", "treasury-db", "JDBC"], ["treasury", "event-bus", "Kafka"],
  ["fraud", "risk-profile", "HTTP"], ["fraud", "risk-db", "Mongo DB"],
  ["risk-profile", "customer-db", "Mongo DB"], ["sanctions", "watchlist-feed", "HTTP"],
  ["sanctions", "customer-db", "JDBC"], ["ledger-sync", "payment-db", "JDBC"],
  ["ledger-sync", "hsm", "CUSTOM"], ["ledger-sync", "recon-queue", "JMS"],
  ["reconciliation", "recon-queue", "JMS"], ["reconciliation", "payment-db", "JDBC"],
  ["notifications", "notification-queue", "JMS"], ["notifications", "email-provider", "HTTP"],
  ["audit-service", "audit-db", "Mongo DB"], ["audit-service", "event-bus", "Kafka"],
  ["monitoring", "event-bus", "Kafka"], ["monitoring", "data-lake", "CUSTOM"],
  ["reporting", "payment-db", "JDBC"], ["reporting", "treasury-db", "JDBC"],
  ["reporting", "data-lake", "Amazon S3"], ["access-analytics", "event-bus", "Kafka"],
  ["access-analytics", "audit-db", "Mongo DB"], ["access-analytics", "data-lake", "Amazon S3"],
  ["change-control", "audit-service", "HTTP"], ["change-control", "audit-db", "Mongo DB"],
  ["event-bus", "audit-service", "Kafka"], ["event-bus", "monitoring", "Kafka"]
];

const criticalityWeight = { critical: 4, high: 3, medium: 2, low: 1 };

export function createDemoData(now = new Date()) {
  const observedAt = now.toISOString();
  const entities = entityDefinitions.map((definition, index) => {
    const [id, mne, serviceName, displayName, type, criticality, owner, description] = definition;
    const lastSeenAt = new Date(now.getTime() - (index % 7) * 11 * 60_000).toISOString();
    const lastAccessedAt = new Date(now.getTime() - (index % 9) * 7 * 60_000).toISOString();
    return {
      _id: id,
      mne,
      serviceName,
      displayName,
      type,
      criticality,
      criticalityWeight: criticalityWeight[criticality],
      owner,
      description,
      environment: index % 6 === 0 ? "DR" : "Production",
      region: index % 5 === 0 ? "Azure East US 2" : "Azure East US",
      resilienceTier: criticality === "critical" ? "Tier 0" : criticality === "high" ? "Tier 1" : "Tier 2",
      dataClassification: ["DATABASE", "STORAGE"].includes(type) ? "Confidential" : "Internal",
      monitoringStatus: index % 11 === 0 ? "Degraded" : "Healthy",
      active: true,
      accessCount24h: 8200 + ((index * 7919) % 92000),
      accessCount7d: 74000 + ((index * 35717) % 780000),
      firstSeenAt: new Date(now.getTime() - (190 + index * 9) * 86_400_000).toISOString(),
      lastSeenAt,
      lastAccessedAt,
      observedAt,
      createdAt: observedAt,
      updatedAt: observedAt,
      source: "SYNTHETIC_APP_DYNAMICS",
      sourceFields: { Mne: mne, ServiceName: serviceName, ServiceType: type },
      searchableText: `${displayName}. ${description} Owned by ${owner}. ${type} with ${criticality} criticality.`,
      outboundIds: [],
      inboundIds: []
    };
  });

  const byId = new Map(entities.map((entity) => [entity._id, entity]));
  const dependencies = dependencyDefinitions.map(([sourceEntityId, targetEntityId, protocol], index) => {
    byId.get(sourceEntityId).outboundIds.push(targetEntityId);
    byId.get(targetEntityId).inboundIds.push(sourceEntityId);
    return {
      _id: `dep-${String(index + 1).padStart(3, "0")}`,
      sourceEntityId,
      targetEntityId,
      protocol,
      flowDirection: "to",
      originalFlowDirection: "to",
      source: "SYNTHETIC_APP_DYNAMICS",
      observedAt,
      firstSeenAt: new Date(now.getTime() - (120 + index) * 86_400_000).toISOString(),
      lastSeenAt: new Date(now.getTime() - (index % 5) * 13 * 60_000).toISOString(),
      accessCount24h: 1800 + ((index * 1237) % 46000),
      active: true
    };
  });

  return { entities, dependencies };
}

export const demoSummary = {
  entityCount: entityDefinitions.length,
  dependencyCount: dependencyDefinitions.length
};
