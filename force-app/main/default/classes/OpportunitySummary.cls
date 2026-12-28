/**
 * 로그인한 사용자가 볼 수 있는 영업기회의 건수와 금액 합계.
 * with sharing을 빼면 다른 팀의 금액이 합계로 새어 나간다 (OpportunityVisibilityTest가 확인).
 */
public with sharing class OpportunitySummary {
    public Integer count { get; private set; }
    public Decimal totalAmount { get; private set; }

    public static OpportunitySummary forNamePrefix(String prefix) {
        String pattern = prefix + '%';
        AggregateResult row = [
            SELECT COUNT(Id) cnt, SUM(Amount) total
            FROM Opportunity
            WHERE Name LIKE :pattern
        ];
        OpportunitySummary result = new OpportunitySummary();
        result.count = (Integer) row.get('cnt');
        result.totalAmount = row.get('total') == null ? 0 : (Decimal) row.get('total');
        return result;
    }
}
