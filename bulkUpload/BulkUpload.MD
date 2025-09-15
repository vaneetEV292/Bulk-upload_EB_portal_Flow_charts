flowchart TD
    A[START: Bulk Upload Request] --> B[Parse Request Parameters]
    B --> C[Extract uniqueField, requiredField, uploadType]
    C --> D[Initialize Arrays: errorData, successData, newDatas]
    D --> E[Determine createdBy from user context]
    
    E --> F[Remove Duplicates within Upload Batch]
    F --> G{Duplicates Found?}
    G -->|Yes| H[Add duplicates to errorData]
    G -->|No| I[Continue with filteredData]
    H --> I
    
    I --> J[FOR EACH Record in Upload Data]
    J --> K{What Upload Type?}
    
    K -->|Contact| L[CONTACT VALIDATION PATH]
    K -->|Client| M[CLIENT VALIDATION PATH]
    K -->|Employee/Dependent| N[EMPLOYEE/DEPENDENT VALIDATION PATH]
    
    %% Contact Validation Branch
    L --> L1[Process Organization ID & Client Lookup]
    L1 --> L2[Validate Required Fields: Mobile, etc.]
    L2 --> L3[Format & Validate Data Types]
    L3 --> L4[Check Mobile Uniqueness in DB]
    L4 --> L5{Contact Validation Passed?}
    L5 -->|No| ERROR[Add to errorData]
    L5 -->|Yes| GEOCODE[Geographic Validation]
    
    %% Client Validation Branch
    M --> M1[Set Location as Registered Address]
    M1 --> M2[Validate Required Fields: Organization Email, Name]
    M2 --> M3[Format & Validate Data Types]
    M3 --> M4[Validate Salary Brackets Format]
    M4 --> M5[Check Organization Email Uniqueness]
    M5 --> M6{Client Validation Passed?}
    M6 -->|No| ERROR
    M6 -->|Yes| GEOCODE
    
    %% Employee/Dependent Validation Branch
    N --> N1{Record Type?}
    N1 -->|Employee| N2[Validate Employee Fields]
    N1 -->|Dependent| N3[Validate Dependent Fields]
    
    N2 --> N4[Validate Client ID & Status]
    N4 --> N5[Validate Policy Assignment]
    N5 --> N6[Check Email/ID Uniqueness]
    N6 --> N7{Employee Validation Passed?}
    N7 -->|No| ERROR
    N7 -->|Yes| GEOCODE
    
    N3 --> N8[Extract & Validate Primary Employee ID]
    N8 --> N9[Validate Relationship & Age Limits]
    N9 --> N10[Check Dependent Count Limits]
    N10 --> N11[Validate Policy Inheritance]
    N11 --> N12{Dependent Validation Passed?}
    N12 -->|No| ERROR
    N12 -->|Yes| GEOCODE
    
    %% Common Geographic Validation
    GEOCODE --> GEO1[Validate Country exists in DB]
    GEO1 --> GEO2{Country Valid?}
    GEO2 -->|No & Required| ERROR
    GEO2 -->|Yes/Optional| GEO3[Validate State for Country]
    GEO3 --> GEO4{State Valid?}
    GEO4 -->|No & Required| ERROR
    GEO4 -->|Yes/Optional| GEO5[Validate City for State/Country]
    GEO5 --> GEO6{City Valid?}
    GEO6 -->|No & Required| ERROR
    GEO6 -->|Yes/Optional| UNIQUE
    
    %% Final Uniqueness Check
    UNIQUE --> U1[Build matchedFields from uniqueField]
    U1 --> U2[Check Database for Duplicates]
    U2 --> U3{Duplicate Exists?}
    U3 -->|Yes| ERROR
    U3 -->|No| SAVE
    
    %% Save Process
    SAVE --> S1[Generate ID: contactId/clientId/employeeId]
    S1 --> S2[Format Final Data]
    S2 --> S3[Execute Database Save]
    S3 --> S4[Add to successData]
    S4 --> CONTINUE
    
    ERROR --> CONTINUE[Continue to Next Record]
    
    CONTINUE --> LOOP{More Records?}
    LOOP -->|Yes| J
    LOOP -->|No| FINALIZE
    
    %% Finalization
    FINALIZE --> F1[Merge All Error Data]
    F1 --> F2[Prepare Response Object]
    F2 --> F3{Any Successful Processing?}
    F3 -->|Yes| SUCCESS_RESP[Return Success Response]
    F3 -->|No| ERROR_RESP[Return Error: No Data Saved]
    
    SUCCESS_RESP --> F4[Include Success/Error Counts]
    F4 --> SPECIAL{Special Processing?}
    
    SPECIAL -->|Client Upload & Portal Enabled| PORTAL[Create User Account & Send Welcome Email]
    SPECIAL -->|No| END_SUCCESS[END: Process Complete]
    
    PORTAL --> END_SUCCESS
    ERROR_RESP --> END_ERROR[END: Process Failed]
    
    %% Styling
    classDef startEnd fill:#e1f5fe,stroke:#01579b,stroke-width:3px
    classDef process fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef decision fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef error fill:#ffebee,stroke:#c62828,stroke-width:2px
    classDef success fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef validation fill:#e8eaf6,stroke:#3f51b5,stroke-width:2px
    classDef database fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    
    class A,END_SUCCESS,END_ERROR startEnd
    class B,C,D,E,F,I,J,L1,L2,L3,M1,M2,M3,M4,N2,N3,N4,N5,N6,N8,N9,N10,N11,GEO1,GEO3,GEO5,U1,U2,S1,S2,S3,F1,F2,PORTAL process
    class G,K,L5,M6,N1,N7,N12,GEO2,GEO4,GEO6,U3,LOOP,F3,SPECIAL decision
    class ERROR,ERROR_RESP error
    class SAVE,S4,SUCCESS_RESP,F4 success
    class L,M,N,L4,M5,GEOCODE,UNIQUE validation
    class U2,S3 database