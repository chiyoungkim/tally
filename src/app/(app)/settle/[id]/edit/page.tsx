import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { SettleForm } from "../../settle-form";

export default async function EditSettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const settlement = await prisma.settlement.findUnique({
    where: { id },
    include: { fromPerson: true, toPerson: true },
  });
  if (!settlement || settlement.deletedAt) notFound();

  const otherPersonId = settlement.fromPersonId === user.id ? settlement.toPersonId : settlement.fromPersonId;
  const returnTo = settlement.groupId ? `/groups/${settlement.groupId}` : `/people/${otherPersonId}`;

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold">Edit payment</h1>
      <div className="mt-6">
        <SettleForm
          settlementId={settlement.id}
          fromPersonId={settlement.fromPersonId}
          toPersonId={settlement.toPersonId}
          fromName={settlement.fromPerson.name}
          toName={settlement.toPerson.name}
          amount={settlement.amount.toString()}
          currency={settlement.currency}
          method={settlement.method}
          date={settlement.date.toISOString().slice(0, 10)}
          note={settlement.note ?? undefined}
          groupId={settlement.groupId ?? undefined}
          returnTo={returnTo}
        />
      </div>
    </div>
  );
}
