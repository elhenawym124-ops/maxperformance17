import { useGroupsData } from "./useGroupsData";
import { useGroupDrawer } from "./useGroupDrawer";
import { useGroupModal } from "./useGroupModal";
import { useGroupEnroll } from "./useGroupEnroll";
import { useGroupAttendance } from "./useGroupAttendance";

export function useEducationGroups({
  isEn,
  propEnableSubjects,
}: {
  isEn: boolean;
  propEnableSubjects?: boolean;
}) {
  const data = useGroupsData(isEn, propEnableSubjects);
  const drawer = useGroupDrawer({ fetchData: data.fetchData, isEn });
  const modal = useGroupModal({
    fetchData: data.fetchData,
    groups: data.groups,
    activeGroup: drawer.activeGroup,
    setActiveGroup: drawer.setActiveGroup,
    fetchGroupDetails: drawer.fetchGroupDetails,
    enableSubjects: data.enableSubjects,
    isEn,
  });
  const enroll = useGroupEnroll({
    activeGroup: drawer.activeGroup,
    setActiveGroup: drawer.setActiveGroup,
    groupDetails: drawer.groupDetails,
    allStudents: data.allStudents,
    fetchGroupDetails: drawer.fetchGroupDetails,
    fetchData: data.fetchData,
    isEn,
  });
  const attendance = useGroupAttendance({
    activeGroup: drawer.activeGroup,
    groupDetails: drawer.groupDetails,
    fetchGroupDetails: drawer.fetchGroupDetails,
    isEn,
  });
  return { ...data, ...drawer, ...modal, ...enroll, ...attendance };
}
