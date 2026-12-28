/**
 * 영업기회 권한 테스트 표 (docs/permission-matrix.md)
 * 모든 조회와 수정은 해당 사용자의 권한으로 실행한다 (USER_MODE).
 * 거부된 수정은 오류뿐 아니라 저장된 값이 그대로인지도 확인한다.
 */
@IsTest
private class OpportunityVisibilityTest {
    private static final String PREFIX = 'QA-PERM-';
    private static final Decimal AMOUNT = 1000;
    private static final Decimal CHANGED = 2000;

    private static final String REP1 = 'rep1';
    private static final String PEER1 = 'peer1';
    private static final String LEAD1 = 'lead1';
    private static final String REP2 = 'rep2';
    private static final String PEER2 = 'peer2';
    private static final String LEAD2 = 'lead2';
    private static final String ADMIN = 'admin';

    @TestSetup
    static void createUsers() {
        Map<String, Id> roles = new Map<String, Id>();
        for (UserRole r : [SELECT Id, DeveloperName FROM UserRole WHERE DeveloperName LIKE 'Sales_Team%']) {
            roles.put(r.DeveloperName, r.Id);
        }
        Id salesProfile = [SELECT Id FROM Profile WHERE Name = 'Minimum Access - Salesforce'].Id;
        Id adminProfile = [SELECT Id FROM Profile WHERE Name = 'System Administrator'].Id;

        List<User> sales = new List<User>{
            newUser(REP1, salesProfile, roles.get('Sales_Team1_Rep')),
            newUser(PEER1, salesProfile, roles.get('Sales_Team1_Rep')),
            newUser(LEAD1, salesProfile, roles.get('Sales_Team1_Lead')),
            newUser(REP2, salesProfile, roles.get('Sales_Team2_Rep')),
            newUser(PEER2, salesProfile, roles.get('Sales_Team2_Rep')),
            newUser(LEAD2, salesProfile, roles.get('Sales_Team2_Lead'))
        };
        // runAs는 라이선스 수와 관계없이 사용자를 만든다. Developer Edition은 라이선스가 적다.
        for (User u : sales) {
            System.runAs(u) {
            }
        }
        System.runAs(newUser(ADMIN, adminProfile, null)) {
            Id permissionSet = [SELECT Id FROM PermissionSet WHERE Name = 'Sales_Opportunity'].Id;
            List<PermissionSetAssignment> assignments = new List<PermissionSetAssignment>();
            for (User u : [SELECT Id FROM User WHERE Username LIKE '%@qa-perm.example.com' AND ProfileId = :salesProfile]) {
                assignments.add(new PermissionSetAssignment(AssigneeId = u.Id, PermissionSetId = permissionSet));
            }
            System.assertEquals(sales.size(), assignments.size(), '권한 집합을 받을 영업 사용자 수');
            insert assignments;
        }
    }

    // ── 1. 기본 권한: 영업1팀 담당자의 영업기회 ─────────────────

    @IsTest
    static void ownerCanReadAndEdit() {
        assertAccess(REP1, true, true);
    }

    @IsTest
    static void teammateCanReadButNotEdit() {
        assertAccess(PEER1, true, false);
    }

    @IsTest
    static void teamLeadCanReadAndEdit() {
        assertAccess(LEAD1, true, true);
    }

    @IsTest
    static void otherTeamRepHasNoAccess() {
        assertAccess(REP2, false, false);
    }

    @IsTest
    static void otherTeamLeadHasNoAccess() {
        assertAccess(LEAD2, false, false);
    }

    @IsTest
    static void adminCanReadAndEdit() {
        assertAccess(ADMIN, true, true);
    }

    // ── 2. 권한이 바뀌는 순간 ────────────────────────────────

    @IsTest
    static void changingOwnerMovesAccessToNewTeam() {
        Id oppId = createOpportunity(REP1, null);
        System.assert(canRead(PEER1, oppId), '변경 전에는 1팀 동료가 볼 수 있어야 한다');
        System.assert(!canRead(PEER2, oppId), '변경 전에는 2팀이 볼 수 없어야 한다');

        Id newOwner = user(REP2).Id;
        System.runAs(user(ADMIN)) {
            update as user new Opportunity(Id = oppId, OwnerId = newOwner);
        }

        for (String key : new List<String>{ REP1, PEER1, LEAD1 }) {
            System.assert(!canRead(key, oppId), '담당자가 바뀐 뒤 볼 수 없어야 한다: ' + key);
        }
        for (String key : new List<String>{ REP2, PEER2, LEAD2 }) {
            System.assert(canRead(key, oppId), '담당자가 바뀐 뒤 볼 수 있어야 한다: ' + key);
        }
    }

    @IsTest
    static void movingToAnotherTeamRemovesAccess() {
        Id oppId = createOpportunity(REP1, null);
        System.assert(canRead(PEER1, oppId), '이동 전에는 볼 수 있어야 한다');

        Id team2 = [SELECT Id FROM UserRole WHERE DeveloperName = 'Sales_Team2_Rep'].Id;
        User peer = user(PEER1);
        System.runAs(user(ADMIN)) {
            update new User(Id = peer.Id, UserRoleId = team2);
        }

        System.assert(!canRead(PEER1, oppId), '2팀으로 옮긴 뒤 볼 수 없어야 한다');
    }

    // ── 3. 다른 길로 새는지 ─────────────────────────────────

    @IsTest
    static void summaryExcludesOtherTeam() {
        createOpportunity(REP1, null);
        createOpportunity(REP2, null);

        System.runAs(user(REP2)) {
            OpportunitySummary summary = OpportunitySummary.forNamePrefix(PREFIX);
            System.assertEquals(1, summary.count, '본인 영업기회만 세어야 한다');
            System.assertEquals(AMOUNT, summary.totalAmount, '다른 팀 금액이 합계에 들어가면 안 된다');
        }
        System.runAs(user(ADMIN)) {
            System.assertEquals(2, OpportunitySummary.forNamePrefix(PREFIX).count, '관리자는 모두 세어야 한다');
        }
    }

    @IsTest
    static void accountOwnerCannotSeeOtherTeamsOpportunity() {
        Account acc = new Account(Name = PREFIX + 'Account', OwnerId = user(REP2).Id);
        System.runAs(user(ADMIN)) {
            insert acc;
        }
        Id oppId = createOpportunity(REP1, acc.Id);

        System.assert(!canRead(REP2, oppId), '고객사 담당자라도 다른 팀의 영업기회는 볼 수 없어야 한다');
    }

    // ── 도우미 ──────────────────────────────────────────

    private static void assertAccess(String key, Boolean readable, Boolean editable) {
        Id oppId = createOpportunity(REP1, null);

        System.assertEquals(readable, canRead(key, oppId), key + ' 조회');
        System.assertEquals(editable, tryEdit(key, oppId), key + ' 수정');

        System.runAs(user(ADMIN)) {
            Decimal saved = [SELECT Amount FROM Opportunity WHERE Id = :oppId].Amount;
            System.assertEquals(editable ? CHANGED : AMOUNT, saved, key + ' 수정 시도 뒤 저장된 금액');
        }
    }

    private static Boolean canRead(String key, Id oppId) {
        Boolean found;
        System.runAs(user(key)) {
            found = ![SELECT Id, Amount FROM Opportunity WHERE Id = :oppId WITH USER_MODE].isEmpty();
        }
        return found;
    }

    private static Boolean tryEdit(String key, Id oppId) {
        Boolean saved = false;
        System.runAs(user(key)) {
            try {
                update as user new Opportunity(Id = oppId, Amount = CHANGED);
                saved = true;
            } catch (DmlException e) {
                saved = false;
            }
        }
        return saved;
    }

    /** 담당자는 admin이 정한다. 고객사가 비공개여도 같은 방식으로 만들기 위해서다. */
    private static Id createOpportunity(String ownerKey, Id accountId) {
        Opportunity opp = new Opportunity(
            Name = PREFIX + ownerKey,
            StageName = 'Prospecting',
            CloseDate = Date.today().addDays(30),
            Amount = AMOUNT,
            AccountId = accountId,
            OwnerId = user(ownerKey).Id
        );
        System.runAs(user(ADMIN)) {
            insert opp;
        }
        return opp.Id;
    }

    private static User user(String key) {
        return [SELECT Id FROM User WHERE Username = :username(key)];
    }

    private static String username(String key) {
        return key + '@qa-perm.example.com';
    }

    private static User newUser(String key, Id profileId, Id roleId) {
        return new User(
            Username = username(key),
            Email = username(key),
            LastName = key,
            Alias = key,
            ProfileId = profileId,
            UserRoleId = roleId,
            EmailEncodingKey = 'UTF-8',
            LanguageLocaleKey = 'en_US',
            LocaleSidKey = 'en_US',
            TimeZoneSidKey = 'Asia/Seoul'
        );
    }
}
