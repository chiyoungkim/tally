import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./password-form";
import { PaymentHandlesForm } from "./payment-handles-form";

export default async function AccountPage() {
  const user = await requireUser();
  const person = await prisma.person.findUnique({ where: { id: user.id } });
  if (!person) redirect("/login");

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Account</h1>
      <p className="mt-1 text-sm text-muted-foreground">Manage your name, email, and password.</p>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Profile</h2>
        <ProfileForm currentName={person.name} currentEmail={person.email ?? ""} />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Payment handles</h2>
        <PaymentHandlesForm
          currentVenmoHandle={person.venmoHandle ?? ""}
          currentPaypalHandle={person.paypalHandle ?? ""}
        />
      </div>

      <div className="mt-8">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Password</h2>
        <PasswordForm />
      </div>
    </div>
  );
}
