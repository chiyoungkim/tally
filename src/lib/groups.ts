import type { Group, GroupMember, SplitType } from "@prisma/client";

type GroupWithMembers = Group & { members: GroupMember[] };

export type GroupFormData = {
  id: string;
  name: string;
  memberIds: string[];
  defaultSplitType: "EQUAL" | "PERCENTAGE" | "SHARES";
  defaultSplitValues: Record<string, string>;
};

/** Shapes a group + members into the props the expense forms expect, including its default split rule. */
export function mapGroupForForm(group: GroupWithMembers): GroupFormData {
  const defaultSplitType = group.defaultSplitType as SplitType | null;
  return {
    id: group.id,
    name: group.name,
    memberIds: group.members.map((m) => m.personId),
    defaultSplitType: defaultSplitType === "PERCENTAGE" || defaultSplitType === "SHARES" ? defaultSplitType : "EQUAL",
    defaultSplitValues: (group.defaultSplitValues as Record<string, string> | null) ?? {},
  };
}
