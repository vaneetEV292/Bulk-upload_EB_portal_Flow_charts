flowchart TD
    A[Start: Employee Modal] --> B{Is First Record Dependent?}
    
    B -->|Yes| C[Process Parent/In-Law Relations]
    C --> D[Determine Allowed Group]
    D --> E[Remove Duplicate Relations]
    
    B -->|No| E[Remove Duplicate Relations]
    E --> F[Check Child Count Limits]
    F --> G[Remove Duplicates by Unique Fields]
    
    G --> H[For Each Record in Data Array]
    H --> I{Required Fields Present?}
    
    I -->|No| J[Add to Error Data]
    I -->|Yes| K[Validate Data Format]
    
    K -->|Invalid| J
    K -->|Valid| L{Member Type?}
    
    L -->|Employee| M[Employee Validation Path]
    L -->|Dependent| N[Dependent Validation Path]
    
    M --> M1[Validate Employee Fields]
    M1 --> M2[Format Salary Bracket]
    M2 --> M3[Validate Date of Joining]
    M3 --> M4[Validate Date of Birth vs DOJ]
    M4 --> M5[Validate Client ID]
    M5 --> M6{Client Active?}
    
    M6 -->|No| J
    M6 -->|Yes| M7[Validate Location Requirements]
    M7 --> M8[Validate Departments/Designations]
    M8 --> M9[Validate Salary Brackets]
    M9 --> M10{Policy Provided?}
    
    M10 -->|Yes| M11[Validate Policy-Client Match]
    M11 --> M12[Validate Policy Status]
    M12 --> M13[Validate Grade Requirements]
    M13 --> M14[Employee Policy Validation]
    M14 --> M15{Validation Passed?}
    
    M15 -->|No| J
    M15 -->|Yes| S[Save Employee Data]
    
    M10 -->|No| M16[Check Email Uniqueness]
    M16 --> S
    
    N --> N1[Validate Dependent Fields]
    N1 --> N2[Extract Primary Employee ID]
    N2 --> N3{Primary Employee Valid Format?}
    
    N3 -->|No| J
    N3 -->|Yes| N4[Find Primary Employee in DB]
    N4 --> N5{Primary Employee Exists?}
    
    N5 -->|No| J
    N5 -->|Yes| N6[Check Primary Employee Status]
    N6 --> N7{Employee Active?}
    
    N7 -->|No| J
    N7 -->|Yes| N8[Validate Policy Assignment]
    N8 --> N9[Check Relationship Validity]
    N9 --> N10{Relationship = Child?}
    
    N10 -->|Yes| N11[Validate Child Age Limits]
    N11 --> N12[Check Child Count Limits]
    N12 --> N13[Track Children per Employee]
    N13 --> N20
    
    N10 -->|No| N14[Check Existing Relations]
    N14 --> N15{Relation Already Exists?}
    
    N15 -->|Yes| J
    N15 -->|No| N16{Single Parent Policy?}
    
    N16 -->|Yes| N17[Validate Parent Groups]
    N17 --> N18{Parent Group Valid?}
    
    N18 -->|No| J
    N18 -->|Yes| N19[Validate Policy Status]
    
    N16 -->|No| N19
    N19 --> N20[Dependent Policy Validation]
    
    N20 --> N21{All Validations Passed?}
    N21 -->|No| J
    N21 -->|Yes| S
    
    S --> T[Add to Success Data]
    J --> U[Continue to Next Record]
    T --> U
    
    U --> V{More Records?}
    V -->|Yes| H
    V -->|No| W[Return Results]
    
    W --> X[End: Success and Error Counts]
    
    style A fill:#e1f5fe
    style X fill:#c8e6c9
    style J fill:#ffcdd2
    style S fill:#dcedc8
    style M fill:#fff3e0
    style N fill:#f3e5f5