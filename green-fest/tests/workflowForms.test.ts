import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readProjectFile(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), 'utf8');
}

test('Cleaner registration is a separate route and records a pending application without granting a role', () => {
  const app = readProjectFile('src/App.tsx');
  const page = readProjectFile('src/pages/CleanerApplyPage.tsx');
  const service = readProjectFile('src/services/firestore/cleanerApplicationsService.ts');
  const rules = readProjectFile('firestore.rules');

  assert.match(app, /cleaner_apply:\s*'\/cleaner-apply'/);
  assert.match(app, /if \(view === 'cleaner_apply'\)/);
  for (const field of ['full_name', 'applicant_type', 'institutional_id', 'phone', 'availability', 'preferred_zone_id', 'preferred_work_types', 'experience', 'additional_details']) {
    assert.ok(service.includes(field), `Cleaner application service is missing ${field}`);
  }
  assert.match(service, /status:\s*'pending'/);
  assert.match(page, /assignParticipantRole:\s*false/);
  assert.match(service, /await assertCurrentUserIsAdmin\(\)/);
  assert.match(service, /existing Volunteer profile or role was found/);
  assert.match(rules, /match \/cleanerApplications\/\{applicationId\}/);
  assert.match(rules, /applicationId == request\.auth\.uid/);
  assert.match(rules, /allow list: if isAdmin\(\)/);
  assert.match(rules, /roles\.hasOnly\(\['participant'\]\)/);
  assert.match(rules, /request\.auth\.token\.email != 'rezwanahmedtorabee\.s7@gmail\.com'/);
  const volunteerService = readProjectFile('src/services/firestore/operationsService.ts');
  const volunteerPage = readProjectFile('src/pages/VolunteerApplyPage.tsx');
  const translations = readProjectFile('src/constants/i18n.ts');
  const roleWorkflow = readProjectFile('src/utils/workflow.ts');
  assert.match(translations, /Campus Volunteer Application/);
  assert.match(volunteerPage, /isCleanerAccount/);
  assert.match(volunteerService, /Cleaner accounts use the separate Cleaner workflow/);
  assert.match(roleWorkflow, /nextRoles\.push\('volunteer'\)/);
  assert.match(roleWorkflow, /if \(existingRoles\.includes\('cleaner'\)\) return existingRoles/);
});

test('Cleaner approval requires an explicit Admin-selected zone and does not silently use applicant preference', () => {
  const admin = readProjectFile('src/features/admin/AdminCleanersAssignmentsSection.tsx');
  const service = readProjectFile('src/services/firestore/cleanerApplicationsService.ts');

  assert.match(admin, /assignedZoneId: finalZoneByApplication\[application\.id\] \|\| undefined/);
  assert.match(admin, /Select final zone/);
  assert.match(admin, /!finalZoneByApplication\[application\.id\]/);
  assert.match(service, /Select the final campus zone before approving/);
  assert.match(service, /roles: approvedRoles/);
  assert.match(service, /'cleaner'/);
});

test('Public issue report form is unauthenticated, cascading, and supports open areas without a dustbin', () => {
  const app = readProjectFile('src/App.tsx');
  const page = readProjectFile('src/pages/PublicIssueReportPage.tsx');
  const service = readProjectFile('src/services/firestore/issuesService.ts');
  const rules = readProjectFile('firestore.rules');

  assert.match(app, /report_issue:\s*'\/report-issue'/);
  assert.match(page, /Select a building first/);
  assert.match(page, /Dustbin \(optional\)/);
  assert.match(page, /Open area \/ not specified/);
  assert.match(page, /reporter_type/);
  assert.match(service, /if \(!user\)/);
  assert.match(service, /reporter_name/);
  assert.match(service, /reporter_contact/);
  assert.match(rules, /!isSignedIn\(\)[\s\S]*?incoming\(\)\.reporter_type in \['student', 'teacher', 'staff'\]/);
  assert.match(rules, /match \/issueReports\/\{reportId\}/);
  assert.match(rules, /allow delete: if false/);
  assert.match(rules, /incoming\(\)\.keys\(\)\.hasOnly\(\[[\s\S]*?'action_history'[\s\S]*?incoming\(\)\.action_history\.size\(\) == 1/);
  assert.match(rules, /incoming\(\)\.action_history\[0\]\.action == 'reported_public'/);
});

test('Public reports are not publicly readable and root/mirror rules stay identical', () => {
  const rootRules = readProjectFile('firestore.rules');
  const mirroredRules = readProjectFile('firebase/firestore.rules');
  const issueBlock = rootRules.slice(rootRules.indexOf('match /issueReports/{reportId}'), rootRules.indexOf('// Waste Collection Records'));

  assert.equal(rootRules, mirroredRules);
  assert.match(issueBlock, /allow get: if[\s\S]*isAdmin\(\)/);
  assert.match(issueBlock, /allow list: if isAdmin\(\)/);
  assert.match(issueBlock, /!isSignedIn\(\)/);
  assert.match(issueBlock, /allow delete: if false/);
});
