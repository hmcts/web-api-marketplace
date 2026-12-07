/** How a production request's status reads on the page. Unknown statuses are shown as sent. */
export function statusText(status: string): string {
  return (
    {
      SUBMITTED: 'Submitted',
      IN_REVIEW: 'In review',
      MORE_INFORMATION_NEEDED: 'More information needed',
      APPROVED: 'Approved',
      DECLINED: 'Declined',
    }[status] ?? status
  );
}
