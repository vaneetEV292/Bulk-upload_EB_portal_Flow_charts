flowchart TD
    A[START: Contact Upload Request] --> B{Parse Request Parameters}
    B --> C[Parse uniqueField from request.body]
    B --> D[Parse requiredField from request.body] 
    B --> E[Set keyField = Mobile]
    B --> F[Initialize Arrays: errorData, successData, newDatas]
    
    C --> G[Determine createdBy based on user.parentsId]
    D --> G
    E --> G
    F --> G
    
    G --> H[Remove Duplicates within Upload Batch]
    H --> I{Check removeDuplicatesByFields result}
    I -->|Has Duplicates| J[Add duplicates to errorData]
    I -->|No Duplicates| K[Continue with filteredData]
    J --> K
    
    K --> L[FOR EACH Contact Record in filteredData]
    
    L --> M[Process Organization ID]
    M --> N{Organization ID exists?}
    N -->|Yes| O[Parse Client ID from EV00 format]
    N -->|No| P[Set None of these as default]
    
    O --> Q{Client found in database?}
    Q -->|Yes| R[Set organization details from Client]
    Q -->|No| P
    R --> S[Validate Required Fields]
    P --> S
    
    S --> T{All required fields present?}
    T -->|No| U[Add to errorData with missing field info]
    T -->|Yes| V[Validate Data Format]
    
    V --> W[Format Dates using dateFormat]
    W --> X{Data format valid?}
    X -->|No| Y[Add to errorData with format error]
    X -->|Yes| Z[Validate Contact-Specific Fields]
    
    Z --> AA{Contact fields valid?}
    AA -->|No| BB[Add to errorData with field error]
    AA -->|Yes| CC[Check Database for Existing Mobile]
    
    CC --> DD{Mobile already exists?}
    DD -->|Yes| EE[Add to errorData: Data already exists]
    DD -->|No| FF[Add to newDatas array for processing]
    
    U --> GG[Continue to next record]
    Y --> GG
    BB --> GG
    EE --> GG
    FF --> GG
    
    GG --> HH{More records to process?}
    HH -->|Yes| L
    HH -->|No| II[CALL dataSkipNewContacts]
    
    II --> JJ[FOR EACH record in newDatas]
    JJ --> KK[Extract Country, State, City]
    KK --> LL[Create Regex patterns for geographic validation]
    
    LL --> MM{Country exists in database?}
    MM -->|No and Country provided| NN[Add to errorData: Country does not exist]
    MM -->|Yes or No Country| OO[Validate State]
    
    OO --> PP{State exists for Country?}
    PP -->|No and State provided| QQ[Add to errorData: State does not exist]
    PP -->|Yes or No State| RR[Validate City]
    
    RR --> SS{City exists for State/Country?}
    SS -->|No and City provided| TT[Add to errorData: City does not exist]
    SS -->|Yes or No City| UU[Check Unique Field Duplicates]
    
    UU --> VV[Build matchedFields object from uniqueField]
    VV --> WW[Call getSkipValue for duplicate check]
    WW --> XX{Duplicate found in database?}
    XX -->|Yes| YY[Add to errorData: Data already exists]
    XX -->|No| ZZ[Generate Contact ID]
    
    ZZ --> AAA[Get last contactId from database]
    AAA --> BBB[Calculate: contactId = lastContactId + 1 + index]
    BBB --> CCC[Format dates using dateFormat]
    CCC --> DDD[SAVE: Call saveQuery with contact data]
    DDD --> EEE[Add to successData array]
    
    NN --> FFF[Continue to next record]
    QQ --> FFF
    TT --> FFF
    YY --> FFF
    EEE --> FFF
    
    FFF --> GGG{More records in newDatas?}
    GGG -->|Yes| JJ
    GGG -->|No| HHH[Merge errorData from both phases]
    
    HHH --> III[Prepare Response Object]
    III --> JJJ{Any data processed?}
    JJJ -->|Yes| KKK[Return Success Response with counts]
    JJJ -->|No| LLL[Return Error: Data Not Saved]
    
    KKK --> MMM[Response with success and error counts]
    LLL --> NNN[Error Response]
    
    classDef startEnd fill:#e1f5fe,stroke:#01579b,stroke-width:3px
    classDef process fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef decision fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef error fill:#ffebee,stroke:#c62828,stroke-width:2px
    classDef success fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef database fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    
    class A,MMM,NNN startEnd
    class B,C,D,E,F,G,H,M,O,R,S,V,W,Z,CC,II,JJ,KK,LL,UU,VV,WW,ZZ,AAA,BBB,CCC,EEE,HHH,III process
    class I,N,Q,T,X,AA,DD,HH,MM,PP,SS,XX,GGG,JJJ decision
    class U,Y,BB,EE,NN,QQ,TT,YY,LLL error
    class FF,DDD,KKK success
    class O,Q,CC,DD,MM,PP,SS,XX,AAA,DDD database