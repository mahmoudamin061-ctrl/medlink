export declare const canDoctorSeePatient: (c: any[], d: string, p: string) => boolean;
export declare const canLabSeeRequest: (r: any, labId: string) => boolean;
export declare const canPatientSeeRecord: (r: any, patientId: string) => boolean;
export declare const canSendToLab: (v: any) => boolean;
export declare function signVisit(v: any, doctorId: string, now?: string): any;
export declare function sendLabRequest(v: any, r: any): any;
export declare const shareIsActive: (s: any, now?: number) => boolean;
