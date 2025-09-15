flowchart TD
    A[START: Client Upload Request] --> B{Parse Request Parameters}
    B --> C[Parse uniqueField from request.body]
    B --> D[Parse requiredField from request.body] 
    B --> E[Set keyField = Organization Email]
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
    
    K --> L[FOR EACH Client Record in filteredData]
    
    L --> M[Process Organization ID]
    M --> N[Set Location Name = Registered Address]
    N --> O[Set Location Type = Registered Address]
    
    O --> P{All required fields present?}
    P -->|No| Q[Add to errorData with missing field info]
    P -->|Yes| R[Validate Data Format]
    
    R --> S[Format Dates using dateFormat]
    S --> T{Data format valid?}
    T -->|No| U[Add to errorData with format error]
    T -->|Yes| V[Validate Client-Specific Fields]
    
    V --> W[validateClientBulkUploadFields]
    W --> X{Client fields valid?}
    X -->|No| Y[Add to errorData with field validation error]
    X -->|Yes| Z[Check Database for Existing Organization Email]
    
    Z --> AA[getKeyValueFromDb for Organization Email]
    AA --> BB{Organization Email already exists?}
    BB -->|Yes| CC[Add to errorData: Data already exists]
    BB -->|No| DD[Add to newDatas array for processing]
    
    Q --> EE[Continue to next record]
    U --> EE
    Y --> EE
    CC --> EE
    DD --> EE
    
    EE --> FF{More records to process?}
    FF -->|Yes| L
    FF -->|No| GG[CALL dataSkipNew function]
    
    GG --> HH[FOR EACH record in newDatas]
    HH --> II[Extract Country, State, City, Organization data]
    II --> JJ[Parse Salary Brackets if present]
    
    JJ --> KK{Salary Brackets format valid?}
    KK -->|No| LL[Add to errorData: Invalid Salary Bracket]
    KK -->|Yes or Empty| MM{Organization name provided?}
    
    MM -->|No| NN[Add to errorData: Organization is required]
    MM -->|Yes| OO[Create Regex patterns for geographic validation]
    
    OO --> PP{Country exists in database?}
    PP -->|No and Country provided| QQ[Add to errorData: Country does not exist]
    PP -->|Yes or No Country| RR[Validate State]
    
    RR --> SS{State exists for Country?}
    SS -->|No and State provided| TT[Add to errorData: State does not exist]
    SS -->|Yes or No State| UU[Validate City]
    
    UU --> VV{City exists for State/Country?}
    VV -->|No and City provided| WW[Add to errorData: City does not exist]
    VV -->|Yes or No City| XX[Check Unique Field Duplicates]
    
    XX --> YY[Build matchedFields object from uniqueField]
    YY --> ZZ[Call getSkipValue for duplicate check]
    ZZ --> AAA{Duplicate found in database?}
    AAA -->|Yes| BBB[Skip processing - data exists]
    AAA -->|No| CCC[Generate Client ID]
    
    CCC --> DDD[Get last clientId from database]
    DDD --> EEE[Calculate: clientId = lastClientId + 1 + index]
    EEE --> FFF[Validate Ownership data]
    FFF --> GGG{Ownership exists in system?}
    GGG -->|No| HHH[Add to errorData: Ownership does not present]
    GGG -->|Yes| III[Filter SPOC Address Keys]
    
    III --> JJJ[Format dates using dateFormat]
    JJJ --> KKK[SAVE: Call saveQuery with client data]
    KKK --> LLL[Add to successData array]
    
    LL --> MMM[Continue to next record]
    NN --> MMM
    QQ --> MMM
    TT --> MMM
    WW --> MMM
    BBB --> MMM
    HHH --> MMM
    LLL --> MMM
    
    MMM --> NNN{More records in newDatas?}
    NNN -->|Yes| HH
    NNN -->|No| OOO[Merge errorData from both phases]
    
    OOO --> PPP[Prepare Response Object]
    PPP --> QQQ{Any data processed successfully?}
    QQQ -->|Yes| RRR[Return Success Response]
    QQQ -->|No| SSS[Return Error: Data Not Saved]
    
    RRR --> TTT[Response includes: successData count, skipCount, errorData]
    SSS --> UUU[Error Response]
    
    TTT --> VVV[Check if Employer Portal enabled]
    VVV --> WWW{enableEmployerPortal = true?}
    WWW -->|Yes| XXX[Create Client User Account]
    WWW -->|No| YYY[Skip user account creation]
    
    XXX --> ZZZ[Generate random password]
    ZZZ --> AAAA[Hash password with bcrypt]
    AAAA --> BBBB[Send welcome email to Organization Email]
    BBBB --> YYY
    
    YYY --> CCCC[END: Return Final Response]
    UUU --> CCCC
    
    classDef startEnd fill:#e1f5fe,stroke:#01579b,stroke-width:3px
    classDef process fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef decision fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef error fill:#ffebee,stroke:#c62828,stroke-width:2px
    classDef success fill:#e8f5e8,stroke:#2e7d32,stroke-width:2px
    classDef database fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    classDef email fill:#f1f8e9,stroke:#33691e,stroke-width:2px
    
    class A,CCCC startEnd
    class B,C,D,E,F,G,H,M,N,O,R,S,V,W,Z,AA,GG,HH,II,JJ,OO,XX,YY,CCC,DDD,EEE,FFF,III,JJJ,OOO,PPP,VVV,ZZZ,AAAA process
    class I,P,T,X,BB,FF,KK,MM,PP,SS,VV,AAA,GGG,NNN,QQQ,WWW decision
    class Q,U,Y,CC,LL,NN,QQ,TT,WW,HHH,SSS error
    class DD,KKK,LLL,RRR success
    class AA,Z,DDD,KKK database
    class XXX,BBBB email