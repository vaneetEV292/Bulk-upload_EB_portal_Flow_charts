flowchart TD
    A[START: Bulk Upload Request] --> B[Parse Request Parameters]
    B --> C[Extract Fields: uniqueField, requiredField, uploadType]
    C --> D[Initialize Arrays: errorData, successData, stagedData]
    D --> E[Determine createdBy from user context]
    
    %% Stage 1 - Preprocessing
    E --> F[Run Local Duplicate Removal - in-memory]
    F --> G[Normalize & Pre-Format Data - dates, strings]
    G --> H[Batch Validate Required Fields & Data Types]
    H --> I{Any Invalid Records?}
    I -->|Yes| J[Add invalids to errorData]
    I -->|No| K[Proceed with valid records]
    J --> K
    
    %% Stage 2 - Bulk DB Checks
    K --> L[Extract All Keys for Bulk Lookup - emails, IDs, policies]
    L --> M[Single Query per Entity Type: fetch all matches in one DB call]
    M --> N[Build Lookup Maps in-memory]
    
    %% Stage 3 - Validation per Record - in-memory only
    N --> O[FOR EACH Record: Validate against lookup maps]
    O --> P{Passes Validation?}
    P -->|No| Q[Add to errorData]
    P -->|Yes| R[Add to stagedData]
    Q --> CONTINUE
    R --> CONTINUE
    
    CONTINUE --> S{More Records?}
    S -->|Yes| O
    S -->|No| T[Proceed with stagedData]
    
    %% Stage 4 - Bulk Save
    T --> U[Prepare Bulk Insert Payload]
    U --> V[Perform Single Bulk Insert - transaction/ordered]
    V --> W[DB Returns Inserted + Errors]
    W --> X[Split Success vs Failed Records]
    X --> Y[Merge with errorData]
    
    %% Finalization
    Y --> Z[Prepare Response: successCount, errorCount, errors list]
    Z --> END[END: Return Response]
    
    classDef startEnd fill:#e1f5fe,stroke:#01579b,stroke-width:3px
    classDef process fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef decision fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef error fill:#ffebee,stroke:#c62828,stroke-width:2px
    classDef success fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef database fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    
    class A,END startEnd
    class B,C,D,E,F,G,H,L,M,N,O,U,V,W,X,Z process
    class I,P,S decision
    class J,Q error
    class R success
    class V,W database