# GreenFest — Firestore Data Model

The live application uses the named database `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4` in Firebase project `utilitarian-dominion-3bpf3`. The exact field-level contract is enforced in `firestore.rules`; consult the rule validators before changing a document shape.

## Identity and access

- `users/{uid}`: private user profile and account state.
- `userRoles/{uid}`: explicitly granted role list and operational scope.
- `staffDirectory/{docId}`: staff-facing directory records.
- `notifications/{notificationId}`: user-scoped notifications.

## Participant and legacy waste workflows

- `universities/{universityId}`, `teams/{teamId}`
- `stations/{stationId}`, `contributions/{contributionId}`
- `volunteers/{volunteerId}`, `shifts/{shiftId}`, `attendance/{attendanceId}`
- `rewardCatalog/{rewardId}`, `rewardClaims/{claimId}`, `rewardLedger/{ledgerId}`
- `announcements/{announcementId}`, `tickets/{ticketId}`, `incidents/{incidentId}`
- `inventory/{inventoryId}`, `handovers/{handoverId}`
- `publicLeaderboard/{entryId}`, `publicStats/{statId}`
- `qrTokens/{tokenId}`, `system/{configId}`, `auditLogs/{auditId}`

## BAUST campus operations

- `zones/{zoneId}`: top-level campus zones.
- `buildings/{buildingId}`, `floors/{floorId}`, `areas/{areaId}`: cascading campus location hierarchy.
- `dustbins/{binId}`, `wasteCategories/{categoryId}`: bin and waste stream configuration.
- `cleanerAssignments/{assignmentId}`: approved Cleaner operational scope.
- `cleaningSchedules/{scheduleId}`, `cleaningTasks/{taskId}`: planned and assigned work.
- `attendanceWindows/{windowId}`, `attendanceRecords/{recordId}`: attendance windows and submitted records.
- `issueReports/{reportId}`, `maintenanceTasks/{taskId}`: campus issue and maintenance workflows.
- `wasteCollectionRecords/{recordId}`, `collectionPointTransfers/{transferId}`: waste collection and transfer records.
- `systemSettings/{settingId}`: protected campus settings.

## Data integrity principles

- Document IDs and ownership fields must be validated.
- Role grants and operational assignments are never self-service.
- Application approval must be idempotent.
- Points and ledger mutations must be atomic and idempotent.
- Public documents must not contain email, phone, student ID or other private profile fields.
- Real records must not be deleted by demo cleanup.
- Keep `firestore.rules` identical to `firebase/firestore.rules`, and keep the two index files synchronized.
